"""Interface Telegram : notifications, commandes, boutons, analyse d'URL, de texte et de captures."""

from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime
from io import BytesIO

import structlog
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, LinkPreviewOptions, Message, Update
from telegram.constants import ParseMode
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

from .ai import AnalysteIA, BudgetDepasse, IAIndisponible, Image
from .config import ALIAS, Config, ConfigError
from .db import Database
from .fetch import LectureRefusee, extraire_urls, identifiant_de, lire_page, plateforme_de
from .ingest.imap_poller import relever
from .knowledge import BaseConnaissances
from .models import Analyse, Annonce
from .pipeline import Pipeline, Resultat
from .render import e, fiche_annonce, ligne_courte
from .sante import battement
from .settings import Settings

log = structlog.get_logger(__name__)
SANS_APERCU = LinkPreviewOptions(is_disabled=True)

AIDE = """<b>AutoHunter</b> — votre chasseur de voitures d'occasion.

<b>Analyser une annonce</b>
• Envoyez son <b>lien</b>. Si le site interdit la lecture automatique, AutoHunter vous le dira.
• Ou envoyez des <b>captures d'écran</b> de l'annonce (jusqu'à 4, en album) ou son <b>texte copié</b>.

<b>Suivre</b>
/top — meilleures annonces des 30 derniers jours
/enregistrees — vos annonces enregistrées
/voir_N — revoir l'annonce n° N

<b>Réglages</b> (modifiables à tout moment)
/criteres — voir tous vos critères
/set &lt;réglage&gt; &lt;valeur&gt; — modifier, ex. <code>/set budget 9500</code>, <code>/set km 140000</code>,
   <code>/set carburants essence,diesel</code>, <code>/set departements 14,50,61</code>, <code>/set seuil 75</code>
/reset &lt;réglage&gt; — revenir à la valeur par défaut
/veto — motorisations et boîtes sous veto ; <code>/veto off &lt;fiche&gt;</code> ou <code>/veto on &lt;fiche&gt;</code>

<b>Service</b>
/pause et /reprendre — suspendre ou relancer les notifications
/budget — dépenses IA du mois
/statut — état du service · /diagnostic — dernières erreurs techniques
"""


def clavier(listing_id: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([[
        InlineKeyboardButton("💾 Enregistrer", callback_data=f"save:{listing_id}"),
        InlineKeyboardButton("🙈 Ignorer", callback_data=f"ignore:{listing_id}"),
        InlineKeyboardButton("🔍 Approfondir", callback_data=f"deep:{listing_id}"),
    ]])


class AutoHunterBot:
    def __init__(self, settings: Settings, db: Database, cfg: Config, kb: BaseConnaissances):
        self.settings, self.db, self.cfg, self.kb = settings, db, cfg, kb
        self.pipeline = Pipeline(db, cfg, kb)
        self.ia = AnalysteIA(settings, cfg, db)
        self.app: Application | None = None
        self._albums: dict[str, list[Message]] = {}
        self._lock_collecte = asyncio.Lock()

    # ------------------------------------------------------------------ propriétaire
    def proprietaire(self) -> int | None:
        return self.settings.telegram_owner_id or self.db.kv_get("owner_id")

    def autorise(self, update: Update) -> bool:
        uid = update.effective_user.id if update.effective_user else None
        return uid is not None and uid == self.proprietaire()

    async def cmd_start(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        uid = update.effective_user.id
        if self.proprietaire() is None:
            code = self.settings.telegram_pairing_code.get_secret_value() if self.settings.telegram_pairing_code else None
            if code:
                ok = bool(ctx.args) and ctx.args[0] == code
            else:
                # Sans code : le premier /start dans les 48 h suivant la mise en service devient propriétaire.
                debut = self.db.kv_get("premier_demarrage")
                ok = debut is not None and (datetime.now(UTC) - datetime.fromisoformat(debut)).total_seconds() < 48 * 3600
            if ok:
                self.db.kv_set("owner_id", uid)
                self.db.kv_set("owner_chat_id", update.effective_chat.id)
                log.info("proprietaire_appaire", user_id=uid)
                await update.message.reply_html("✅ Appairage réussi. AutoHunter vous obéit désormais, "
                                                "et à vous seul.\n\n" + AIDE)
                return
            await update.message.reply_text("Ce bot est privé.")
            return
        if uid != self.proprietaire():
            await update.message.reply_text("Ce bot est privé.")
            return
        self.db.kv_set("owner_chat_id", update.effective_chat.id)
        await update.message.reply_html(AIDE)

    def chat_id(self) -> int | None:
        return self.db.kv_get("owner_chat_id") or self.proprietaire()

    # ------------------------------------------------------------------ envoi
    async def envoyer_fiche(self, analyse: Analyse, prefixe: str = "", chat_id: int | None = None) -> None:
        chat_id = chat_id or self.chat_id()
        if not chat_id or not self.app:
            return
        hist = self.pipeline.historique_prix(analyse.listing_id) if analyse.listing_id else None
        texte = (prefixe + "\n" if prefixe else "") + fiche_annonce(analyse, hist)
        kb = clavier(analyse.listing_id) if analyse.listing_id else None
        photo = next((p for p in analyse.annonce.photos if p.startswith("http")), None)
        if photo and analyse.annonce.collecte_via in ("page", "email"):
            try:
                await self.app.bot.send_photo(chat_id, photo)
            except Exception:  # noqa: BLE001 — une photo indisponible ne doit pas bloquer la fiche
                log.info("photo_non_envoyee", url=photo)
        await self.app.bot.send_message(chat_id, texte, parse_mode=ParseMode.HTML, reply_markup=kb,
                                        link_preview_options=SANS_APERCU)

    async def notifier(self, r: Resultat) -> None:
        if self.db.kv_get("pause", False):
            return
        if not self.pipeline.doit_notifier(r):
            return
        prefixe = ""
        if r.baisse_prix:
            prefixe = f"📉 <b>Baisse de prix</b> : {r.baisse_prix[0]} € → {r.baisse_prix[1]} €"
        elif r.analyse.confiance == "faible" and r.analyse.score < self.cfg["notifications.seuil_immediat"]:
            prefixe = "🔎 <b>Données partielles mais prometteuses</b> — touchez « Approfondir »."
        else:
            prefixe = "🚨 <b>Nouvelle opportunité</b>"
        await self.envoyer_fiche(r.analyse, prefixe)
        self.pipeline.marquer_notifiee(r.analyse.listing_id)
        # Analyse IA automatique pour les toutes meilleures, dans la limite quotidienne et du budget.
        an = r.analyse
        if (self.settings.ai_configured and an.score >= self.cfg["ia.seuil_analyse_auto"]
                and self.db.ia_analyses_auto_aujourdhui() < self.cfg["ia.analyses_auto_par_jour"]):
            await self._approfondir(an, self.chat_id(), tache="analyse_auto")

    # ------------------------------------------------------------------ collecte
    async def job_collecte(self, ctx: ContextTypes.DEFAULT_TYPE | None = None) -> None:
        if self._lock_collecte.locked():
            return
        async with self._lock_collecte:
            self.db.kv_set("dernier_cycle", datetime.now(UTC).isoformat(timespec="seconds"))
            await battement(self.settings)
            if not self.settings.imap_configured:
                return
            try:
                mails = await asyncio.to_thread(relever, self.settings, self.db)
                self.db.kv_set("derniere_releve_ok", datetime.now(UTC).isoformat(timespec="seconds"))
            except Exception as ex:  # noqa: BLE001
                log.exception("releve_imap_echec")
                await self._alerte_technique(f"Lecture de la boîte e-mail impossible : {type(ex).__name__}")
                return
            for mail in mails:
                for annonce in mail.annonces:
                    await self.traiter(annonce)
                self.db.email_marquer(mail.message_id, len(mail.annonces))

    async def traiter(self, annonce: Annonce) -> Resultat:
        """Analyse une annonce reçue par alerte, en lisant sa page si c'est autorisé."""
        if (annonce.url and self.cfg["collecte.lecture_pages_si_autorisee"]
                and annonce.plateforme not in self.cfg["collecte.plateformes_sans_lecture"]):
            bloquees = self.db.kv_get("plateformes_bloquees", {})
            if annonce.plateforme not in bloquees:
                try:
                    page = (await lire_page(annonce.url)).annonce
                    page.description = "\n".join(x for x in (page.description, annonce.description) if x)
                    page.photos = page.photos or annonce.photos
                    page.collecte_via = "email+page"
                    annonce = page
                except LectureRefusee as ex:
                    # Coupe-circuit : on ne retente plus cette plateforme avant 24 h.
                    bloquees[annonce.plateforme] = datetime.now(UTC).isoformat(timespec="seconds")
                    self.db.kv_set("plateformes_bloquees", bloquees)
                    log.info("lecture_page_refusee", plateforme=annonce.plateforme, raison=str(ex))
        r = self.pipeline.analyser(annonce)
        await self.notifier(r)
        return r

    async def job_maintenance(self, ctx: ContextTypes.DEFAULT_TYPE | None = None) -> None:
        # Lève le coupe-circuit des plateformes après 24 h.
        bloquees = self.db.kv_get("plateformes_bloquees", {})
        maintenant = datetime.now(UTC)
        restantes = {p: t for p, t in bloquees.items()
                     if (maintenant - datetime.fromisoformat(t)).total_seconds() < 86400}
        if restantes != bloquees:
            self.db.kv_set("plateformes_bloquees", restantes)
        # Sauvegarde quotidienne locale (copie cohérente de la base).
        jour = maintenant.strftime("%Y-%m-%d")
        if self.db.kv_get("derniere_sauvegarde") != jour:
            dest = self.settings.data_dir / "sauvegardes" / f"autohunter-{jour}.db"
            await asyncio.to_thread(self.db.backup_to, dest)
            for vieux in sorted(dest.parent.glob("autohunter-*.db"))[:-14]:
                vieux.unlink(missing_ok=True)
            self.db.kv_set("derniere_sauvegarde", jour)

    async def _alerte_technique(self, texte: str) -> None:
        derniere = self.db.kv_get("derniere_alerte_technique")
        if derniere and (datetime.now(UTC) - datetime.fromisoformat(derniere)).total_seconds() < 6 * 3600:
            return
        self.db.kv_set("derniere_alerte_technique", datetime.now(UTC).isoformat(timespec="seconds"))
        if self.app and self.chat_id():
            await self.app.bot.send_message(self.chat_id(), f"⚙️ {texte}\nJe m'en occupe ; aucune action requise "
                                            "de votre part sauf indication contraire.")

    # ------------------------------------------------------------------ messages libres
    async def on_message(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        msg = update.message
        if msg.media_group_id:
            # Album de captures : on attend la fin de l'album avant de traiter.
            self._albums.setdefault(msg.media_group_id, []).append(msg)
            if len(self._albums[msg.media_group_id]) == 1:
                ctx.job_queue.run_once(self._fin_album, 2.5, data=msg.media_group_id, chat_id=msg.chat_id)
            return
        if msg.photo:
            await self._analyser_captures([msg], msg.caption)
            return
        texte = msg.text or ""
        urls = extraire_urls(texte)
        if urls:
            await self._analyser_url(msg, urls[0])
        elif len(texte) >= 80:
            await self._analyser_texte(msg, texte)
        else:
            await msg.reply_html("Envoyez le lien d'une annonce, son texte, ou des captures d'écran. /aide")

    async def _fin_album(self, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        msgs = self._albums.pop(ctx.job.data, [])
        if msgs:
            legende = next((m.caption for m in msgs if m.caption), None)
            await self._analyser_captures(msgs, legende)

    async def _analyser_url(self, msg: Message, url: str) -> None:
        attente = await msg.reply_text("⏳ Lecture de l'annonce…")
        annonce = Annonce(url=url, plateforme=plateforme_de(url), identifiant=identifiant_de(url),
                          collecte_via="url")
        try:
            annonce = (await lire_page(url)).annonce
        except LectureRefusee as ex:
            # Annonce déjà reçue par e-mail d'alerte ? On réutilise ce qu'on en sait.
            connue = self.db.query("SELECT id FROM listings WHERE url=? OR cle=?",
                                   (url.split("?")[0], f"{annonce.plateforme}:{annonce.identifiant}"))
            an = self.pipeline.charger(connue[0]["id"]) if connue else None
            if an is None:
                await attente.edit_text(
                    f"🚫 Lecture impossible : {ex}.\n\nPour respecter les conditions du site, je ne contourne pas "
                    "cette protection. Envoyez-moi plutôt des captures d'écran de l'annonce (photos, prix, "
                    "caractéristiques, description) ou son texte copié : je les analyserai.")
                return
            await attente.delete()
            await self.envoyer_fiche(an, "ℹ️ Page illisible automatiquement ; voici ce que je sais grâce à "
                                     "l'alerte e-mail. Envoyez des captures pour compléter.", chat_id=msg.chat_id)
            return
        r = self.pipeline.analyser(annonce)
        await attente.delete()
        await self.envoyer_fiche(r.analyse, chat_id=msg.chat_id)

    async def _analyser_texte(self, msg: Message, texte: str) -> None:
        url = next(iter(extraire_urls(texte)), None)
        annonce = Annonce(description=texte, url=url, collecte_via="texte", plateforme="saisie manuelle")
        r = self.pipeline.analyser(annonce)
        await self.envoyer_fiche(r.analyse, chat_id=msg.chat_id)

    async def _telecharger(self, msgs: list[Message]) -> list[Image]:
        images = []
        for m in msgs:
            if not m.photo:
                continue
            f = await m.photo[-1].get_file()
            buf = BytesIO()
            await f.download_to_memory(buf)
            images.append(Image(buf.getvalue(), "image/jpeg"))
        return images

    async def _analyser_captures(self, msgs: list[Message], legende: str | None) -> None:
        msg = msgs[0]
        if not self.settings.ai_configured:
            await msg.reply_text("La lecture de captures nécessite l'IA, qui n'est pas encore configurée. "
                                 "Envoyez plutôt le texte de l'annonce.")
            return
        attente = await msg.reply_text("⏳ Lecture des captures…")
        images = await self._telecharger(msgs)
        try:
            annonce = await self.ia.extraire(images, legende)
            if legende:
                annonce.url = annonce.url or next(iter(extraire_urls(legende)), None)
            r = self.pipeline.analyser(annonce)
            await attente.delete()
            await self.envoyer_fiche(r.analyse, chat_id=msg.chat_id)
            # Les captures contiennent souvent les photos du véhicule : analyse visuelle approfondie.
            await self._approfondir(r.analyse, msg.chat_id, images=images)
        except (BudgetDepasse, IAIndisponible) as ex:
            await attente.edit_text(f"⚠️ {ex}")

    # ------------------------------------------------------------------ boutons
    async def on_bouton(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        q = update.callback_query
        if not self.autorise(update):
            await q.answer()
            return
        action, _, ident = (q.data or "").partition(":")
        try:
            listing_id = int(ident)
        except ValueError:
            await q.answer("Action inconnue")
            return
        self.pipeline.action(listing_id, action)
        if action == "save":
            await q.answer("Enregistrée ✅")
        elif action == "ignore":
            await q.answer("Ignorée : elle ne sera plus notifiée.")
            await q.edit_message_reply_markup(None)
        elif action == "deep":
            await q.answer("Analyse approfondie en cours…")
            an = self.pipeline.charger(listing_id)
            if an:
                await self._approfondir(an, q.message.chat_id)

    async def _approfondir(self, an: Analyse, chat_id: int, images: list[Image] | None = None,
                           tache: str = "analyse_demande") -> None:
        try:
            an.analyse_ia = await self.ia.analyser(an, images=images, tache=tache)
        except (BudgetDepasse, IAIndisponible) as ex:
            if self.app:
                await self.app.bot.send_message(chat_id, f"⚠️ Analyse approfondie impossible : {e(ex)}",
                                                parse_mode=ParseMode.HTML)
            return
        from .scoring import noter
        noter(an, self.cfg)
        self.pipeline.sauver_analyse(an)
        await self.envoyer_fiche(an, "🧠 <b>Analyse approfondie</b>", chat_id=chat_id)

    # ------------------------------------------------------------------ commandes
    async def cmd_aide(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if self.autorise(update):
            await update.message.reply_html(AIDE, link_preview_options=SANS_APERCU)

    async def cmd_criteres(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        modifs = self.cfg.modifications()
        inverse: dict[str, list[str]] = {}
        for court, long in ALIAS.items():
            inverse.setdefault(long, []).append(court)
        lignes = ["<b>Vos critères</b> (✏️ = modifié par vous)"]
        section = None
        for cle, val in self.cfg.a_plat().items():
            sec = cle.split(".")[0]
            if sec != section:
                lignes.append(f"\n<b>{e(sec)}</b>")
                section = sec
            v = ", ".join(map(str, val)) if isinstance(val, list) else val
            v = "aucun" if v == "" else v
            raccourci = f" <i>(/set {inverse[cle][0]})</i>" if cle in inverse else ""
            lignes.append(f"{'✏️ ' if cle in modifs else ''}<code>{e(cle)}</code> = {e(v)}{raccourci}")
        await update.message.reply_html("\n".join(lignes))

    async def cmd_set(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        if len(ctx.args) < 2:
            await update.message.reply_html("Usage : <code>/set réglage valeur</code> — ex. "
                                            "<code>/set budget 9500</code>. Liste : /criteres")
            return
        try:
            cle, avant, apres = self.cfg.modifier(ctx.args[0], " ".join(ctx.args[1:]))
        except ConfigError as ex:
            await update.message.reply_text(f"❌ {ex}")
            return
        await update.message.reply_html(f"✅ <code>{e(cle)}</code> : {e(avant)} → <b>{e(apres)}</b>")

    async def cmd_reset(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update) or not ctx.args:
            return
        try:
            cle, val = self.cfg.reinitialiser(ctx.args[0])
        except ConfigError as ex:
            await update.message.reply_text(f"❌ {ex}")
            return
        await update.message.reply_html(f"↩️ <code>{e(cle)}</code> revient à <b>{e(val)}</b>")

    async def cmd_veto(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        desactives = list(self.cfg["veto.desactives"])
        ajoutes = list(self.cfg["veto.ajoutes"])
        if len(ctx.args) == 2 and ctx.args[0] in ("on", "off"):
            fid = ctx.args[1]
            if not self.kb.fiche(fid.split("/")[0]):
                await update.message.reply_text("Fiche inconnue. Tapez /veto pour la liste.")
                return
            if ctx.args[0] == "off":
                desactives = sorted(set(desactives) | {fid})
                ajoutes = [x for x in ajoutes if x != fid]
            else:
                desactives = [x for x in desactives if x != fid]
                if not any(p["impact"] == "veto" for p in self.kb.fiche(fid.split("/")[0]).problemes):
                    ajoutes = sorted(set(ajoutes) | {fid})
            self.cfg.modifier("veto.desactives", ",".join(desactives) or "aucun")
            self.cfg.modifier("veto.ajoutes", ",".join(ajoutes) or "aucun")
        lignes = ["<b>Base de fiabilité</b> (⛔ veto actif)"]
        for f in self.kb.fiches:
            veto = (any(p["impact"] == "veto" for p in f.problemes) and f.id not in desactives) or f.id in ajoutes
            lignes.append(f"{'⛔' if veto else '🟠'} <code>{e(f.id)}</code> — {e(f.nom)}")
        lignes.append("\nDésactiver un veto : <code>/veto off id</code> · en ajouter un : <code>/veto on id</code>")
        await update.message.reply_html("\n".join(lignes))

    async def cmd_top(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        items = self.pipeline.top()
        if not items:
            await update.message.reply_text("Aucune annonce collectée pour l'instant.")
            return
        await update.message.reply_html("<b>Meilleures annonces (30 jours)</b>\n"
                                        + "\n".join(ligne_courte(i, it) for i, it in enumerate(items, 1)))

    async def cmd_enregistrees(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        items = self.pipeline.enregistrees()
        await update.message.reply_html(
            "<b>Annonces enregistrées</b>\n" + "\n".join(ligne_courte(i, it) for i, it in enumerate(items, 1))
            if items else "Aucune annonce enregistrée.")

    async def cmd_voir(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        m = re.match(r"/voir_(\d+)", update.message.text or "")
        an = self.pipeline.charger(int(m.group(1))) if m else None
        if not an:
            await update.message.reply_text("Annonce introuvable.")
            return
        await self.envoyer_fiche(an, chat_id=update.effective_chat.id)

    async def cmd_pause(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if self.autorise(update):
            self.db.kv_set("pause", True)
            await update.message.reply_text("⏸ Notifications suspendues. La collecte continue. /reprendre")

    async def cmd_reprendre(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if self.autorise(update):
            self.db.kv_set("pause", False)
            await update.message.reply_text("▶️ Notifications réactivées.")

    async def cmd_budget(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        dep, bud = self.ia.depense_usd(), self.ia.budget_usd()
        rows = self.db.query("SELECT tache, COUNT(*) n, SUM(cout_usd) c FROM ia_usage WHERE le >= ? GROUP BY tache",
                             (datetime.now(UTC).strftime("%Y-%m-01"),))
        detail = "\n".join(f"• {e(r['tache'])} : {r['n']} appel(s), {r['c']:.3f} $" for r in rows) or "• aucun appel"
        await update.message.reply_html(
            f"<b>Budget IA du mois</b> : {dep:.2f} $ / {bud:.2f} $ (plafond {self.cfg['ia.budget_mensuel_eur']} €)\n"
            f"Modèle : <code>{e(self.cfg['ia.modele_analyse'])}</code>\n{detail}")

    async def cmd_diagnostic(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        from . import __version__
        from .journal import RECENTS

        lignes = [f"<b>Diagnostic</b> — version {e(__version__)}", "Derniers avertissements/erreurs :"]
        lignes += [f"<code>{e(x[:300])}</code>" for x in list(RECENTS)[-15:]] or ["aucun"]
        await update.message.reply_html("\n".join(lignes)[:4000])

    async def cmd_statut(self, update: Update, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        if not self.autorise(update):
            return
        n = self.db.query("SELECT COUNT(*) n FROM listings WHERE test=0")[0]["n"]
        n24 = self.db.query("SELECT COUNT(*) n FROM listings WHERE test=0 AND premiere_vue >= ?",
                            (datetime.now(UTC).replace(hour=0, minute=0, second=0).isoformat(),))[0]["n"]
        lignes = [
            "<b>État d'AutoHunter</b>",
            f"• Collecte e-mail : {'✅ active' if self.settings.imap_configured else '⏳ boîte e-mail non configurée'}",
            f"• Dernière relève réussie : {e(self.db.kv_get('derniere_releve_ok', 'jamais'))}",
            f"• IA : {'✅ ' + e(self.cfg['ia.modele_analyse']) if self.settings.ai_configured else '⏳ non configurée'}",
            f"• Notifications : {'⏸ en pause' if self.db.kv_get('pause', False) else '▶️ actives'}",
            f"• Annonces en base : {n} (dont {n24} aujourd'hui)",
            f"• Fiches de fiabilité : {len(self.kb.fiches)}",
            f"• Plateformes en pause (blocage) : {e(', '.join(self.db.kv_get('plateformes_bloquees', {})) or 'aucune')}",
        ]
        await update.message.reply_html("\n".join(lignes))

    # ------------------------------------------------------------------ assemblage
    def construire(self) -> Application:
        if self.db.kv_get("premier_demarrage") is None:
            self.db.kv_set("premier_demarrage", datetime.now(UTC).isoformat(timespec="seconds"))
        token = self.settings.telegram_bot_token.get_secret_value()
        app = Application.builder().token(token).build()
        app.add_handler(CommandHandler("start", self.cmd_start))
        app.add_handler(CommandHandler(["aide", "help"], self.cmd_aide))
        app.add_handler(CommandHandler(["criteres", "config"], self.cmd_criteres))
        app.add_handler(CommandHandler("set", self.cmd_set))
        app.add_handler(CommandHandler("reset", self.cmd_reset))
        app.add_handler(CommandHandler("veto", self.cmd_veto))
        app.add_handler(CommandHandler("top", self.cmd_top))
        app.add_handler(CommandHandler(["enregistrees", "saved"], self.cmd_enregistrees))
        app.add_handler(CommandHandler("pause", self.cmd_pause))
        app.add_handler(CommandHandler("reprendre", self.cmd_reprendre))
        app.add_handler(CommandHandler("budget", self.cmd_budget))
        app.add_handler(CommandHandler("statut", self.cmd_statut))
        app.add_handler(CommandHandler("diagnostic", self.cmd_diagnostic))
        app.add_handler(MessageHandler(filters.Regex(r"^/voir_\d+"), self.cmd_voir))
        app.add_handler(CallbackQueryHandler(self.on_bouton))
        app.add_handler(MessageHandler((filters.TEXT & ~filters.COMMAND) | filters.PHOTO, self.on_message))
        app.add_error_handler(self.on_error)
        intervalle = max(1, int(self.cfg["collecte.intervalle_minutes"])) * 60
        app.job_queue.run_repeating(self.job_collecte, interval=intervalle, first=10, name="collecte")
        app.job_queue.run_repeating(self.job_maintenance, interval=3600, first=60, name="maintenance")
        self.app = app
        return app

    async def on_error(self, update: object, ctx: ContextTypes.DEFAULT_TYPE) -> None:
        log.error("erreur_bot", erreur=repr(ctx.error))
        if isinstance(update, Update) and update.effective_message and self.autorise(update):
            await update.effective_message.reply_text(
                "⚠️ Une erreur interne est survenue ; elle est journalisée et sera corrigée.")

