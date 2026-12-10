from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

from pydantic import SecretStr

from autohunter.bot import AutoHunterBot
from autohunter.fetch import analyser_html
from autohunter.models import Annonce


def _bot(services, **maj):
    s = services.settings.model_copy(update={"telegram_bot_token": SecretStr("123456:ABCDEF"),
                                             "telegram_pairing_code": SecretStr("CODE42"), **maj})
    bot = AutoHunterBot(s, services.db, services.cfg, services.kb)
    bot.app = SimpleNamespace(bot=SimpleNamespace(send_message=AsyncMock(), send_photo=AsyncMock()))
    return bot


def _update(uid=7, texte="", chat=70):
    msg = MagicMock()
    msg.text, msg.photo, msg.media_group_id, msg.chat_id = texte, None, None, chat
    msg.reply_html, msg.reply_text = AsyncMock(), AsyncMock()
    return SimpleNamespace(effective_user=SimpleNamespace(id=uid), effective_chat=SimpleNamespace(id=chat),
                           message=msg, effective_message=msg, callback_query=None)


async def test_appairage(services):
    bot = _bot(services)
    u = _update(uid=7)
    await bot.cmd_start(u, SimpleNamespace(args=["MAUVAIS"]))
    assert bot.proprietaire() is None
    await bot.cmd_start(u, SimpleNamespace(args=["CODE42"]))
    assert bot.proprietaire() == 7 and bot.chat_id() == 70
    intrus = _update(uid=8)
    await bot.cmd_start(intrus, SimpleNamespace(args=["CODE42"]))
    intrus.message.reply_text.assert_awaited_with("Ce bot est privé.")


async def test_intrus_ignore(services):
    bot = _bot(services, telegram_owner_id=7)
    u = _update(uid=99)
    await bot.cmd_set(u, SimpleNamespace(args=["budget", "1"]))
    assert services.cfg["budget.max"] == 10000
    u.message.reply_html.assert_not_awaited()


async def test_set_et_criteres(services):
    bot = _bot(services, telegram_owner_id=7)
    u = _update()
    await bot.cmd_set(u, SimpleNamespace(args=["budget", "9", "500"]))
    assert services.cfg["budget.max"] == 9500
    await bot.cmd_set(u, SimpleNamespace(args=["seuil", "200"]))
    u.message.reply_text.assert_awaited()
    await bot.cmd_criteres(u, SimpleNamespace(args=[]))
    texte = u.message.reply_html.await_args.args[0]
    assert "✏️ <code>budget.max</code> = 9500" in texte


async def test_veto_off_on(services):
    bot = _bot(services, telegram_owner_id=7)
    u = _update()
    await bot.cmd_veto(u, SimpleNamespace(args=["off", "psa_puretech_12_turbo"]))
    assert services.cfg["veto.desactives"] == ["psa_puretech_12_turbo"]
    await bot.cmd_veto(u, SimpleNamespace(args=["on", "psa_bmw_16_thp_ep6"]))
    assert services.cfg["veto.ajoutes"] == ["psa_bmw_16_thp_ep6"]


async def test_notification_et_bouton_ignorer(services):
    bot = _bot(services, telegram_owner_id=7)
    services.db.kv_set("owner_chat_id", 70)
    d = ("Mazda 3 2.0 Skyactiv-G 120 ch, Concession, Caen (14000), 2017, 80 000 km, essence, manuelle, "
         "garantie 12 mois, carnet, 8 500 €")
    r = await bot.traiter(Annonce(plateforme="test", identifiant="n1", description=d))
    assert bot.app.bot.send_message.await_count == 1
    # Même annonce, même prix : pas de seconde notification.
    await bot.traiter(Annonce(plateforme="test", identifiant="n1", description=d))
    assert bot.app.bot.send_message.await_count == 1
    q = SimpleNamespace(data=f"ignore:{r.analyse.listing_id}", answer=AsyncMock(),
                        edit_message_reply_markup=AsyncMock(), message=SimpleNamespace(chat_id=70))
    await bot.on_bouton(SimpleNamespace(effective_user=SimpleNamespace(id=7), callback_query=q), None)
    await bot.traiter(Annonce(plateforme="test", identifiant="n1", description=d.replace("8 500", "7 900")))
    assert bot.app.bot.send_message.await_count == 1


async def test_pause(services):
    bot = _bot(services, telegram_owner_id=7)
    services.db.kv_set("owner_chat_id", 70)
    services.db.kv_set("pause", True)
    await bot.traiter(Annonce(plateforme="test", identifiant="p1", description=(
        "Mazda 3 2.0 120 ch, Concession, Caen (14000), 2017, 80 000 km, essence, manuelle, garantie, 8 500 €")))
    bot.app.bot.send_message.assert_not_awaited()


async def test_texte_libre_analyse(services):
    bot = _bot(services, telegram_owner_id=7)
    u = _update(texte="Peugeot 308 1.2 PureTech 130, garage, 2017, 90 000 km, essence, manuelle, 8 300 €, "
                      "très bon état général")
    await bot.on_message(u, SimpleNamespace())
    texte = bot.app.bot.send_message.await_args.args[1]
    assert "VETO" in texte


def test_construire_enregistre_les_commandes(services):
    bot = _bot(services, telegram_owner_id=7)
    app = bot.construire()
    noms = {c for h in app.handlers[0] for c in getattr(h, "commands", [])}
    assert {"start", "set", "criteres", "veto", "top", "budget", "statut", "pause", "reprendre"} <= noms
    assert {j.name for j in app.job_queue.jobs()} == {"collecte", "maintenance"}


def test_html_sans_donnees_structurees():
    html = ("<html><head><title>Clio IV 1.5 dCi 90</title></head><body><nav>menu</nav><script>var x=1;</script>"
            "<div>2016 · 110 000 km · Diesel · Manuelle · 7 200 €</div></body></html>")
    a = analyser_html(html, "https://www.example.com/a/123456").annonce
    assert a.titre == "Clio IV 1.5 dCi 90"
    assert "110 000 km" in a.description and "var x" not in a.description and "menu" not in a.description


async def test_appairage_sans_code(services):
    bot = _bot(services, telegram_pairing_code=None)
    bot.construire()
    u = _update(uid=11)
    await bot.cmd_start(u, SimpleNamespace(args=[]))
    assert bot.proprietaire() == 11
    await bot.cmd_start(_update(uid=12), SimpleNamespace(args=[]))
    assert bot.proprietaire() == 11


async def test_appairage_sans_code_expire(services):
    bot = _bot(services, telegram_pairing_code=None)
    services.db.kv_set("premier_demarrage", "2020-01-01T00:00:00+00:00")
    await bot.cmd_start(_update(uid=11), SimpleNamespace(args=[]))
    assert bot.proprietaire() is None
