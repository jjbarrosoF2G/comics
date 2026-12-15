# Builds site/doomsday.html: free guide of comics to read before Avengers: Doomsday (Dec 18, 2026). ES + EN.
# Edit SECTIONS below and run: python3 site/doomsday-src/build.py
# Picks = Marvel and WEBTOON's official "Doom Before Doomsday" list (Dec 2026). Rules: official covers only, small and
# credited, no interior pages, no movie stills. Pulp does not sell comics and earns no commission.
import os, html, json

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'doomsday.html')
CHECKED_ES, CHECKED_EN = '15 de diciembre de 2026', 'December 15, 2026'

def t(es, en):
    return f'<span class="es">{es}</span><span class="en">{en}</span>'

APP = 'https://www.marvelcomicsapp.com/promotion/doomsday26'
def app(extra_es='', extra_en=''):
    return [('App Marvel Comics (WEBTOON)|Marvel Comics app (WEBTOON)', APP, 'suscripción, lectura en su app' + extra_es, 'subscription, read in its app' + extra_en,
             'plan Ultimate a US$3 el primer mes', 'Ultimate plan for US$3 the first month')]
CR = '© Marvel'
# Each pick: id (cover img/doomsday/<id>-v1.webp), title, by, why (es, en), buy, optional note / deadline badge.
SECTIONS = [
  ('origen', ('1 · Quién es Doom', '1 · Who Doom is'), [
    dict(id='books', title='Books of Doom #1-6 (2005)', by='Ed Brubaker, Pablo Raimondi, Mark Farmer',
         why=('El origen definitivo de Victor von Doom, contado por él mismo: Latveria, su madre, la universidad con Reed Richards y la máscara. Si lees uno solo, que sea este.',
              'The definitive origin of Victor von Doom, told by Doom himself: Latveria, his mother, college with Reed Richards and the mask. If you only read one, make it this.'),
         buy=app(), badge=('Empieza aquí', 'Start here')),
    dict(id='emperor', title='Emperor Doom (1987)', by='David Michelinie, Bob Hall, Keith Williams',
         why=('La novela gráfica clásica en la que Doom controla las mentes del planeta entero y los Vengadores tienen que pararlo. Wonder Man es clave en la resistencia.',
              'The classic graphic novel where Doom takes control of every mind on the planet and the Avengers have to stop him. Wonder Man is key to the resistance.'),
         buy=app(), note=('Disponible en la app desde el 11 de diciembre.', 'In the app since December 11.')),
    dict(id='infamous', title='Infamous Iron Man (2016)', by='Brian Michael Bendis, Alex Maleev',
         why=('Doom se pone la armadura de Iron Man e intenta ser héroe. Con Robert Downey Jr. como Doom en la película, es la lectura que más se antoja.',
              'Doom puts on the Iron Man armor and tries to be a hero. With Robert Downey Jr. playing Doom in the movie, this is the one everyone wants to read.'),
         buy=app()),
    dict(id='drdoom', title='Doctor Doom #1-10 (2019)', by='Christopher Cantwell, Salvador Larroca, Guru-eFX',
         why=('Culpan a Doom de un ataque terrible y tiene que limpiar su nombre. Un Doom más humano, sin dejar de ser Doom.',
              'Doom is framed for a terrible attack and has to clear his name. A more human Doom who is still very much Doom.'),
         buy=app()),
  ]),
  ('hoy', ('2 · Doom hoy', '2 · Doom today'), [
    dict(id='owud', title='One World Under Doom #1-9 (2025)', by='Ryan North, R.B. Silva, David Curiel',
         why=('Doom es el Hechicero Supremo y se declara emperador del mundo. Lo más cercano en tono a lo que promete la película.',
              'Doom is Sorcerer Supreme and declares himself emperor of the world. The closest in tone to what the movie promises.'),
         buy=app()),
    dict(id='allonone', title='Doom All-On-One (2026)', by='Al Ewing, Alessandro Cappuccio, Rachelle Rosenberg',
         why=('Doom baja al infierno para revivir a su madre y desafía a Mefisto. Cincuenta páginas de batalla a doble página.',
              'Doom goes to Hell to bring back his mother and takes on Mephisto. Fifty widescreen battle splash pages.'),
         buy=app()),
    dict(id='strange', title='Challenges of Doom: Doctor Strange (2026)', by='Al Ewing, Christian Rosado, Giada Marchisio',
         why=('Número único: Doom contra Doctor Strange, magia contra magia. Se lee en un rato.',
              'One-shot: Doom versus Doctor Strange, magic against magic. A quick read.'),
         buy=app()),
    dict(id='spidey', title='Challenges of Doom: Spider-Man (2026)', by='Al Ewing, David Messina, Rain Beredo',
         why=('Número único: Doom intenta reclutar a Spider-Man. Corto y muy divertido.',
              'One-shot: Doom tries to recruit Spider-Man. Short and a lot of fun.'),
         buy=app()),
  ]),
  ('curso', ('3 · Series en curso', '3 · Ongoing series'), [
    dict(id='ff', title='Fantastic Four (2025)', by='Ryan North, Humberto Ramos, Victor Olazaba, Edgar Delgado',
         why=('La serie actual de los 4 Fantásticos, los eternos rivales de Doom. Reed y Sue (Pedro Pascal y Vanessa Kirby) están en la película.',
              'The current Fantastic Four series, Doom\'s eternal rivals. Reed and Sue (Pedro Pascal and Vanessa Kirby) are in the movie.'),
         buy=app(), note=('#1 al 18 ya disponibles; el #19 sale el 18 de diciembre.', '#1-18 out now; #19 comes out December 18.')),
    dict(id='doomquest', title='Doomquest (2026)', by='Ryan North, Francesco Mobili',
         why=('Doom emprende una cruzada de puro ego para ganarle a Reed Richards "optimizando" la línea del tiempo.',
              'Doom sets off on a pure-ego quest to beat Reed Richards at "optimizing" the timeline.'),
         buy=app(), note=('#1 al 5 de 10 ya disponibles; el #6 sale el 1 de enero.', '#1-5 of 10 out now; #6 comes out January 1.')),
    dict(id='bpnamor', title='Black Panther & Namor: Doomed (2026)', by='Ethan S. Parker, Griffin Sheridan, Stefano Nesi, Jesus Aburtov',
         why=('Black Panther y Namor viajan al infierno y se topan con el alma errante de Doctor Doom.',
              'Black Panther and Namor travel to Hell and run into the wandering soul of Doctor Doom.'),
         buy=app(), note=('#1 y 2 de 5 ya disponibles; el #3 sale el 18 de diciembre.', '#1-2 of 5 out now; #3 comes out December 18.')),
  ]),
]

def store_name(s, lang):
    if '|' in s:
        es, en = s.split('|'); return es if lang == 'es' else en
    return s

def both(s):
    if '|' in s:
        es, en = s.split('|'); return t(html.escape(es), html.escape(en))
    return html.escape(s)

def card(p):
    buys = ''.join(
        f'<li><a href="{html.escape(u)}" target="_blank" rel="noopener">{t(html.escape(store_name(s,"es")), html.escape(store_name(s,"en")))}</a>'
        f' · {t(html.escape(fe), html.escape(fn))} · <b>{t(html.escape(pe), html.escape(pn))}</b></li>'
        for s, u, fe, fn, pe, pn in p['buy'])
    dl = f'<p class="dl">{t(*p["deadline"])}</p>' if p.get('deadline') else ''
    if p.get('badge'):
        dl = f'<p class="dl gem">{t(*p["badge"])}</p>' + dl
    note = f'<p class="nt">{t(*map(html.escape, p["note"]))}</p>' if p.get('note') else ''
    cls = 'pick wide' if p.get('wide') else 'pick'
    return f'''<article class="{cls}" id="{p['id']}">
<figure><img src="img/doomsday/{p['id']}-v1.webp" alt="{html.escape(p['title'])}" loading="lazy" decoding="async"><figcaption>Portada {CR}</figcaption></figure>
<div class="tx">{dl}<h3>{html.escape(p['title'])}</h3><p class="by">{both(p['by'])}</p>
<p>{t(*map(html.escape, p['why']))}</p>
{note}</div>
</article>'''

body = ''.join(f'<section id="{sid}"><h2>{t(*h)}</h2>' + ''.join(card(p) for p in picks) + '</section>' for sid, h, picks in SECTIONS)

ld = json.dumps({"@context": "https://schema.org", "@type": "ItemList", "author": {"@type": "Person", "name": "Joaquin Barroso"}, "name": "Qué leer antes de Avengers: Doomsday · Pulp Reader",
                 "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": p['title'], "url": p['buy'][0][1]}
                                     for i, p in enumerate(p for _, _, ps in SECTIONS for p in ps)]}, ensure_ascii=False)

TITLE_ES, TITLE_EN = 'Qué leer antes de Avengers: Doomsday', 'What to read before Avengers: Doomsday'
page = f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE_ES} · Pulp Reader</title>
<meta name="description" content="Guía gratis: los 11 cómics de Doctor Doom que Marvel recomienda leer antes de Avengers: Doomsday, en qué orden y dónde leerlos legalmente.">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'">
<meta name="theme-color" content="#07060f">
<meta name="color-scheme" content="dark">
<link rel="canonical" href="https://pulpreader.com/doomsday">
<meta property="og:title" content="{TITLE_ES} · Pulp Reader">
<meta property="og:description" content="Los 11 cómics de Doctor Doom para leer antes del estreno, en orden y dónde leerlos.">
<meta property="og:image" content="https://pulpreader.com/og.png">
<link rel="icon" href="favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<script>(function(){{var l=null;try{{l=new URLSearchParams(location.search).get('lang')}}catch(e){{}}if(l!=='es'&&l!=='en'){{try{{l=localStorage.getItem('pulp.lang')}}catch(e){{}}}}if(l!=='es'&&l!=='en')l='es';document.documentElement.lang=l;window.setLang=function(x){{try{{localStorage.setItem('pulp.lang',x)}}catch(e){{}}document.documentElement.lang=x;document.title=(x==='en'?{TITLE_EN!r}:{TITLE_ES!r})+' · Pulp Reader'}};if(l==='en')document.title={TITLE_EN!r}+' · Pulp Reader'}})();</script>
<script type="application/ld+json">{ld}</script>
<style>
@font-face{{font-family:"Hanken Grotesk";src:url(fonts/hanken-grotesk-latin.woff2) format("woff2");font-weight:100 900;font-display:swap}}
:root{{--bg:#07060f;--card:#110c22;--ink:#eef9ff;--mut:#a3abcf;--line:#262c50;--cy:#3ef3ff;--pk:#ff3fb4;--yl:#ffe94a}}
:root[lang=es] .en,:root[lang=en] .es{{display:none!important}}
body{{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif}}
a{{color:var(--cy)}}
.wrap{{max-width:900px;margin:0 auto;padding:0 22px}}
header{{border-bottom:1px solid var(--line);padding:18px 0}}
header .wrap{{display:flex;align-items:center;gap:18px;flex-wrap:wrap}}
.home{{font-weight:900;font-size:22px;color:#fff;text-decoration:none;letter-spacing:-.02em}}.home small{{color:var(--cy);font-size:11px;letter-spacing:.4em;margin-left:6px}}
nav{{display:flex;gap:14px;flex-wrap:wrap;font-size:15px}}nav a{{color:var(--mut);text-decoration:none}}nav a:hover{{color:#fff}}
.lang{{margin-left:auto;display:flex;gap:4px}}.lang button{{all:unset;cursor:pointer;font:700 13px/1 inherit;padding:7px 10px;border:1px solid var(--line);border-radius:99px;color:var(--mut)}}
:root[lang=es] .lang button:first-child,:root[lang=en] .lang button:last-child{{color:#07060f;background:var(--cy);border-color:var(--cy)}}
main{{padding:34px 0 60px}}
.kick{{color:#5be38a;font-weight:800;font-size:13px;letter-spacing:.22em;text-transform:uppercase;margin:0 0 8px}}
h1{{font-size:clamp(34px,6vw,52px);line-height:1.04;margin:0 0 14px;letter-spacing:-.02em}}
.lede{{font-size:19px;color:#d7dcf3;max-width:680px;margin:0 0 10px}}
.upd{{color:var(--mut);font-size:14px;margin:0 0 8px}}
.pills{{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 6px}}.pills a{{font-size:14px;font-weight:700;text-decoration:none;border:1px solid var(--line);border-radius:99px;padding:6px 12px;color:#d7dcf3}}
h2{{font-size:26px;margin:46px 0 14px;letter-spacing:-.01em}}
.pick{{display:grid;grid-template-columns:150px 1fr;gap:22px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px;margin:0 0 16px}}
.pick.wide{{grid-template-columns:200px 1fr}}
.pick figure{{margin:0}}.pick img{{width:100%;height:auto;display:block;border-radius:6px;box-shadow:0 10px 30px #0008}}
.pick figcaption{{font-size:11.5px;line-height:1.35;color:var(--mut);margin-top:8px}}
.pick h3{{font-size:22px;line-height:1.2;margin:0 0 2px}}.by{{color:var(--mut);font-size:14.5px;margin:0 0 10px}}
.pick p{{margin:0 0 10px}}.wh{{font-weight:800;font-size:12.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--yl);margin:14px 0 4px!important}}
.pick ul{{margin:0;padding-left:18px}}.pick li{{margin:2px 0;font-size:15.5px}}.pick li b{{color:#fff}}
.dl{{display:inline-block;background:var(--pk);color:#fff;font-weight:800;font-size:12.5px;letter-spacing:.06em;border-radius:99px;padding:3px 10px;margin:0 0 8px!important}}
.dl.gem{{background:#5be38a;color:#07060f}}.where{{margin:22px 0 8px}}
.nt{{color:var(--mut);font-size:14px;margin-top:8px!important}}
.box{{border:1px solid var(--line);border-radius:20px;padding:20px 22px;margin:40px 0 0;background:linear-gradient(135deg,#3ef3ff10,#ff3fb410)}}
.box h2{{margin-top:0}}.cta{{display:inline-block;background:var(--yl);color:#07060f;font-weight:900;text-decoration:none;border-radius:12px;padding:12px 18px;margin-top:6px}}
.author{{display:flex;align-items:center;gap:18px;margin:40px 0 0;padding:20px 22px;border:1px solid var(--line);border-radius:20px;background:var(--card)}}.author img{{width:88px;height:88px;border-radius:50%;object-fit:cover;flex:none;box-shadow:0 0 0 3px var(--yl)}}.author p{{margin:0}}.al{{color:var(--mut);font-size:12.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}}.an{{font-size:22px;font-weight:900;line-height:1.2}}.ad{{color:#d7dcf3;font-size:15.5px}}
.fine{{color:var(--mut);font-size:14px;margin-top:30px}}
footer{{border-top:1px solid var(--line);padding:22px 0 40px;color:var(--mut);font-size:14px}}
@media (max-width:560px){{.pick{{grid-template-columns:104px 1fr;gap:14px;padding:16px}}.pick.wide{{grid-template-columns:1fr}}.pick.wide figure{{max-width:260px}}.pick h3{{font-size:19px}}.pick figcaption{{font-size:10.5px}}}}
</style>
</head>
<body>
<header><div class="wrap"><a class="home" href="/">pulp<small>READER</small></a><nav><a href="/">{t('Inicio', 'Home')}</a><a href="/#donde-conseguir">{t('Dónde conseguir cómics', 'Where to get comics')}</a><a href="precios">{t('Precios', 'Pricing')}</a></nav>
<div class="lang"><button onclick="setLang('es')">ES</button><button onclick="setLang('en')">EN</button></div></div></header>
<main><div class="wrap">
<p class="kick">{t('Guía gratis · estreno 18 de diciembre', 'Free guide · in theaters December 18')}</p>
<h1>{t(TITLE_ES, TITLE_EN)}</h1>
<p class="lede">{t('Doctor Doom llega al cine con Robert Downey Jr. Estos son los 11 cómics que Marvel y WEBTOON recomiendan para llegar preparado, ordenados por nosotros: primero quién es Doom, luego el Doom de hoy y al final las series que siguen saliendo.', 'Doctor Doom hits theaters played by Robert Downey Jr. These are the 11 comics Marvel and WEBTOON recommend to get ready, in the order we suggest: first who Doom is, then today\'s Doom, and finally the series still coming out.')}</p>
<p class="upd">{t(f'Lista y precios revisados el {CHECKED_ES}. Pueden cambiar.', f'List and prices checked on {CHECKED_EN}. They may change.')}</p>
<div class="box where"><h2>{t('Dónde leerlos', 'Where to read them')}</h2>
<p>{t('Los 11 están en la <a href="'+APP+'" target="_blank" rel="noopener">app Marvel Comics</a> (de Marvel y WEBTOON). Con la <b>Doom Sale</b>, el plan Ultimate cuesta <b>US$3 el primer mes</b> para suscriptores nuevos, hasta el 3 de enero de 2027. Con el plan Standard algunos números llegan más tarde.', 'All 11 are in the <a href="'+APP+'" target="_blank" rel="noopener">Marvel Comics app</a> (by Marvel and WEBTOON). With the <b>Doom Sale</b>, the Ultimate plan is <b>US$3 for the first month</b> for new subscribers, until January 3, 2027. On the Standard plan some issues arrive later.')}</p>
<p>{t('¿Prefieres comprarlos? Marvel también los vende número por número en Kindle, Apple Books y GlobalComix. En español, busca los tomos de Panini en tu tienda de cómics.', 'Rather buy them? Marvel also sells single issues on Kindle, Apple Books and GlobalComix. In Spanish, look for the Panini collections at your comic shop.')}</p></div>
<div class="pills">{''.join(f'<a href="#{sid}">{t(*h)}</a>' for sid, h, _ in SECTIONS)}</div>
{body}
<div class="box"><h2>{t('¿Y Pulp Reader?', 'And Pulp Reader?')}</h2>
<p>{t('Marvel solo vende sus cómics digitales con DRM, así que estos se leen en sus propias apps. Para todo lo que sí tienes en PDF, CBZ o CBR, compres donde compres, está Pulp Reader.', 'Marvel only sells its digital comics with DRM, so these are read in their own apps. For everything you do own as PDF, CBZ or CBR, wherever you bought it, there is Pulp Reader.')}</p>
<a class="cta" href="https://app.pulpreader.com/">{t('Abrir Pulp Reader', 'Open Pulp Reader')}</a> <a href="regalos" style="margin-left:14px">{t('Guía de regalos sin DRM', 'DRM-free gift guide')}</a></div>
<div class="author"><img src="img/autor/joaquin-v1.webp" alt="Joaquin Barroso" width="88" height="88"><div><p class="al">{t('Guía hecha por', 'Guide by')}</p><p class="an">Joaquin Barroso</p><p class="ad">{t('Lector y coleccionista de cómics por más de 37 años.', 'Comics reader and collector for more than 37 years.')}</p></div></div>
<p class="fine">{t('Guía de fans, sin relación con Marvel, Disney ni WEBTOON. Pulp Reader no vende cómics y no gana comisión. Las portadas se muestran solo para identificar cada cómic y son © Marvel. Fuente de la lista: Marvel y WEBTOON, «Doom Before Doomsday».', 'A fan guide, not affiliated with Marvel, Disney or WEBTOON. Pulp Reader does not sell comics and earns no commission. Covers are shown only to identify each comic and are © Marvel. List source: Marvel and WEBTOON, "Doom Before Doomsday".')} <a href="/#donde-conseguir">{t('Más tiendas legales', 'More legal stores')}</a>.</p>
</div></main>
<footer><div class="wrap">© 2026 Pulp Reader · <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a></div></footer>
</body></html>
'''
open(OUT, 'w').write(page)
print('wrote', os.path.abspath(OUT))
