"""Mise en forme des messages Telegram (HTML)."""

from __future__ import annotations

from html import escape

from .models import Analyse, Fait, Statut

LIMITE = 4000

LIB_SOUS_SCORES = {
    "fiabilite": "Fiabilité", "prix": "Prix", "km_age": "Km/âge", "profil": "Profil",
    "visuel": "Photos", "annonce": "Annonce",
}
ICONE_IMPACT = {"veto": "⛔", "vigilance_forte": "🔴", "vigilance": "🟠", "info": "🔵"}
LIB_IMPACT = {"veto": "VETO", "vigilance_forte": "vigilance forte", "vigilance": "vigilance", "info": "info"}
STATUT_COURT = {Statut.VERIFIE: "vérifié", Statut.VENDEUR: "vendeur", Statut.ESTIME: "estimé",
                Statut.INCONNU: "inconnu"}


def e(x: object) -> str:
    return escape(str(x), quote=False)


def euros(v: int | None) -> str:
    return "?" if v is None else f"{v:,}".replace(",", " ") + " €"


def km(v: int | None) -> str:
    return "?" if v is None else f"{v:,}".replace(",", " ") + " km"


def pastille(score: int, verdict: str) -> str:
    if verdict in ("ÉCARTÉE", "VETO MÉCANIQUE"):
        return "⛔"
    return "🟢" if score >= 80 else "🟡" if score >= 65 else "🟠" if score >= 50 else "🔴"


def _fait(nom: str, f: Fait) -> str:
    if not f.connu:
        return f"{nom} : <i>inconnu</i>"
    s = f"{nom} : {e(f.valeur)} <i>({STATUT_COURT[f.statut]}"
    if f.note:
        s += f", {e(f.note)}"
    return s + ")</i>"


def fiche_annonce(an: Analyse, historique: list[tuple[str, int]] | None = None, complet: bool = True) -> str:
    a, ident = an.annonce, an.identification
    titre = a.titre or " ".join(x for x in (ident.marque.valeur, ident.modele.valeur) if x) or "Annonce"
    lignes = [
        f"{pastille(an.score, an.verdict)} <b>{an.score}/100</b> · confiance {e(an.confiance)} · <b>{e(an.verdict)}</b>"
        + (" · 💰 BONNE AFFAIRE" if an.bonne_affaire else ""),
        f"<b>{e(titre)}</b>",
    ]
    car = " · ".join(x for x in (
        str(a.annee) if a.annee else None,
        km(a.kilometrage) if a.kilometrage is not None else None,
        f"{a.puissance_ch} ch" if a.puissance_ch else None,
        a.carburant, a.boite,
    ) if x)
    lignes.append(f"{euros(a.prix)}" + (f" · {e(car)}" if car else ""))
    vendeur = " · ".join(x for x in (
        a.nom_vendeur, a.ville, f"dépt {a.departement}" if a.departement else None,
        {"pro": "vendeur pro", "particulier": "PARTICULIER"}.get(a.type_vendeur or "", "type de vendeur inconnu"),
    ) if x)
    lignes.append(e(vendeur) + f" · source : {e(a.plateforme)} ({e(a.collecte_via)})")

    if an.eliminatoire:
        lignes += ["", "<b>⛔ Écartée :</b>"] + [f"• {e(x)}" for x in an.eliminatoire]

    lignes += ["", "<b>Identification</b>",
               "• " + _fait("Modèle", ident.modele) if ident.modele.connu else "• Modèle : <i>inconnu</i>",
               "• " + _fait("Génération", ident.generation),
               "• " + _fait("Motorisation", ident.motorisation)]

    # Cote
    c = an.cote
    lignes += ["", "<b>Prix vs marché</b>"]
    if c.mediane:
        ecart = f"{c.ecart_pct:+.0f} %" if c.ecart_pct is not None else "?"
        lignes.append(f"• Médiane des comparables : {euros(c.mediane)} ({ecart}) — {c.echantillon} annonces, "
                      f"fiabilité {e(c.niveau)} <i>(estimé)</i>")
        lignes.append(f"• Fourchette P25–P75 : {euros(c.p25)} – {euros(c.p75)} · segment : {e(c.segment)}")
    else:
        lignes.append(f"• Pas encore assez d'annonces comparables collectées ({c.echantillon}). <i>Cote inconnue.</i>")
    if historique and len(historique) > 1:
        evol = " → ".join(euros(p) for _, p in historique[-5:])
        lignes.append(f"• Historique de prix : {evol}")

    # Fiabilité
    lignes += ["", "<b>Fiabilité mécanique</b>"]
    if an.problemes:
        for p in sorted(an.problemes, key=lambda p: ("veto", "vigilance_forte", "vigilance", "info").index(p.impact)):
            appl = "" if p.applicabilite == "certaine" else f" <i>(applicabilité {e(p.applicabilite.replace('_', ' '))})</i>"
            lignes.append(f"{ICONE_IMPACT[p.impact]} <b>{e(LIB_IMPACT[p.impact])}</b> — {e(p.titre)}{appl}")
            if complet:
                for v in p.a_verifier[:3]:
                    lignes.append(f"   ↳ vérifier : {e(v)}")
                srcs = ", ".join(f'<a href="{e(s["url"])}">{e(s.get("type", "source"))}</a>' for s in p.sources[:3])
                lignes.append(f"   ↳ sources : {srcs}"
                              + (" · <i>fiche non validée par vous</i>" if p.statut_validation != "valide" else ""))
    elif an.identification.motorisation.connu:
        lignes.append("• Aucun problème connu dans la base AutoHunter pour cette motorisation. "
                      "<i>Cela ne prouve pas sa fiabilité : la base est en cours d'enrichissement.</i>")
    else:
        lignes.append("• Motorisation non identifiée : <i>fiabilité inconnue</i> (note plafonnée).")

    if an.points_forts:
        lignes += ["", "<b>✅ Points forts</b>"] + [f"• {e(x)}" for x in an.points_forts]
    if an.alertes:
        lignes += ["", "<b>⚠️ Indices à vérifier</b>"] + [f"• {e(x)}" for x in an.alertes]

    if an.analyse_ia:
        ia = an.analyse_ia
        lignes += ["", f"<b>🧠 Analyse approfondie</b> <i>({e(ia.get('modele', 'IA'))})</i>"]
        if ia.get("synthese"):
            lignes.append(e(ia["synthese"]))
        for cle, titre in (("verifie", "Vérifié"), ("declare_vendeur", "Déclaré par le vendeur"),
                           ("estime", "Estimé"), ("inconnu", "Inconnu"), ("photos", "Photos"),
                           ("risques", "Risques")):
            items = ia.get(cle) or []
            if items:
                lignes.append(f"<u>{titre}</u>")
                lignes += [f"• {e(x)}" for x in items[:6]]

    if complet:
        questions = []
        for p in an.problemes:
            questions += p.questions_vendeur
        questions += ["Pouvez-vous me transmettre le rapport HistoVec et les factures d'entretien ?"]
        lignes += ["", "<b>❓ À demander au vendeur</b>"] + [f"• {e(q)}" for q in dict.fromkeys(questions)][:6]
        if an.inconnues:
            lignes += ["", "<b>Inconnu à ce stade</b> : " + e(", ".join(an.inconnues))]

    ss = " · ".join(f"{LIB_SOUS_SCORES[k]} {round(v * 100)}" for k, v in an.sous_scores.items() if v is not None)
    if ss:
        lignes += ["", f"<i>Détail : {e(ss)}</i>"]
    if a.url:
        lignes.append(f'🔗 <a href="{e(a.url)}">Voir l\'annonce</a>')
    texte = "\n".join(lignes)
    if len(texte) > LIMITE:
        texte = texte[: LIMITE - 20].rsplit("\n", 1)[0] + "\n…"
    return texte


def ligne_courte(i: int, item: dict) -> str:
    a = item["annonce"]
    titre = a.get("titre") or f"{a.get('marque') or ''} {a.get('modele') or ''}".strip() or "Annonce"
    return (f"{pastille(item['score'] or 0, item['verdict'] or '')} <b>{item['score']}</b> · {e(titre[:60])} · "
            f"{euros(a.get('prix'))} · /voir_{item['id']}")
