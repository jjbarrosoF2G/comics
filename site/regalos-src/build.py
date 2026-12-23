# Builds site/regalos.html: the Christmas 2026 comics gift guide (Spanish + English, same toggle as the landing).
# Edit GUIDE below and run: python3 site/regalos-src/build.py
# Rules: official covers only, small and credited, no interior pages. Every pick needs at least one
# DRM-free PDF/CBZ/CBR store. Pulp does not sell comics and earns no commission.
import os, html, json

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'regalos.html')
CHECKED_ES, CHECKED_EN = '14 de diciembre de 2026', 'December 14, 2026'

def t(es, en):
    return f'<span class="es">{es}</span><span class="en">{en}</span>'

# Each pick: id (cover file img/regalos/<id>-v1.webp), title, by, cover credit, why (es, en), buy list, optional note/deadline.
# buy: (store, url, format es, format en, price es, price en)
SECTIONS = [
  ('empieza', ('Para quien empieza', 'For someone just starting'), [
    dict(id='hellboy', title='Hellboy vol. 1: Seed of Destruction', by='Mike Mignola, John Byrne · Dark Horse',
         credit='© Mike Mignola / Dark Horse Comics',
         why=('El origen de Hellboy, contado y dibujado por Mignola: terror, folclor y humor seco. Para quien vio las películas y nunca leyó el cómic.',
              'Hellboy\'s origin, written and drawn by Mignola: horror, folklore and deadpan humor. For anyone who saw the movies and never read the comic.'),
         buy=[('DriveThruComics', 'https://www.drivethrucomics.com/en/product/537081/hellboy-volume-1-seed-of-destruction',
               'PDF con marca de agua', 'Watermarked PDF', 'US$10.99, hoy en oferta a US$5.50', 'US$10.99, on sale today for US$5.50')]),
    dict(id='saga', title='Saga vol. 1', by='Brian K. Vaughan, Fiona Staples · Image',
         credit='© Brian K. Vaughan, Fiona Staples / Image Comics',
         why=('Una space opera sobre una familia en medio de una guerra galáctica. Una de las series más premiadas de los últimos 15 años.',
              'A space opera about a family caught in a galactic war. One of the most awarded series of the last 15 years.'),
         buy=[('Sweet Shop', 'https://sweetshop.app/comics/saga-vol-1-tp', 'PDF sin DRM, se descarga dentro de su app', 'DRM-free PDF, downloaded inside its app',
               'precio de portada US$9.99', 'cover price US$9.99')],
         note=('Para mayores de 16. Sweet Shop vende dentro de su app (iOS y Android); compras ahí y bajas el PDF.', 'For ages 16+. Sweet Shop sells inside its app (iOS and Android); buy there and download the PDF.')),
    dict(id='invincible', title='Invincible vol. 1: Family Matters', by='Robert Kirkman, Cory Walker · Image',
         credit='© Robert Kirkman, Cory Walker / Image Comics',
         why=('El cómic detrás de la serie de Prime Video: un chavo hereda los poderes de su papá, el superhéroe más fuerte del planeta.',
              'The comic behind the Prime Video show: a teenager inherits the powers of his dad, the strongest superhero on Earth.'),
         buy=[('Sweet Shop', 'https://sweetshop.app/comics/invincible-vol-1-family-matters', 'PDF sin DRM, se descarga dentro de su app', 'DRM-free PDF, downloaded inside its app',
               'precio de portada US$12.99', 'cover price US$12.99')],
         note=('Para mayores de 16. Sweet Shop vende dentro de su app (iOS y Android); compras ahí y bajas el PDF.', 'For ages 16+. Sweet Shop sells inside its app (iOS and Android); buy there and download the PDF.')),
    dict(id='dredd', title='Judge Dredd: The Complete Case Files 01', by='John Wagner, Carlos Ezquerra, Pat Mills y más · 2000 AD|John Wagner, Carlos Ezquerra, Pat Mills and more · 2000 AD',
         credit='© Rebellion / 2000 AD',
         why=('Donde empezó el juez más famoso del cómic británico: más de 300 páginas de acción y sátira de los años 70.',
              'Where British comics\' most famous lawman began: 300+ pages of 1970s action and satire.'),
         buy=[('Tienda de 2000 AD|2000 AD shop', 'https://shop.2000ad.com/catalogue/GRN260', 'CBZ y PDF', 'CBZ and PDF', 'US$9.99', 'US$9.99'),
              ('DriveThruComics', 'https://www.drivethrucomics.com/en/product/112762/judge-dredd-the-complete-case-files-1',
               'PDF con marca de agua', 'Watermarked PDF', 'US$10.99', 'US$10.99')],
         note=('Por derechos, no se vende en todos los países.', 'Due to rights, it is not sold in every country.')),
    dict(id='archie', title='Archie Comics Digest #9: Winter Special', by='Archie Comics',
         credit='© Archie Comic Publications',
         why=('Historias cortas de invierno con Archie, Betty y Verónica. Ligero, divertido y para todas las edades.',
              'Short winter stories with Archie, Betty and Veronica. Light, fun and for all ages.'),
         buy=[('GlobalComix', 'https://globalcomix.com/c/archie-comics-digest/chapters/en/9', 'PDF (elige «Buy PDF»)', 'PDF (pick "Buy PDF")', 'US$6.99', 'US$6.99')]),
    dict(id='elfquest', title='The Ultimate ElfQuest', by='Wendy y Richard Pini · Dark Horse|Wendy and Richard Pini · Dark Horse',
         credit='© Warp Graphics / Dark Horse Comics',
         why=('Toda la saga de fantasía de los Pini en un solo paquete, a lo que quieras pagar. Lectura para meses.',
              'The Pinis\' whole fantasy saga in one pay-what-you-want bundle. Months of reading.'),
         buy=[('Humble Bundle', 'https://www.humblebundle.com/books/ultimate-elfquest-dark-horse-comics-books', 'CBZ y PDF', 'CBZ and PDF',
               'pagas lo que quieras, el paquete completo por US$18', 'pay what you want, the full bundle for US$18')],
         deadline=('Hasta el 21 de diciembre', 'Until December 21'),
         note=('Humble te deja comprarlo como regalo al pagar.', 'Humble lets you buy it as a gift at checkout.')),
  ]),
  ('fan', ('Para el fan que ya leyó todo', 'For the fan who has read it all'), [
    dict(id='riceboy', title='Rice Boy', by='Evan Dahm · Iron Circus',
         credit='© Evan Dahm / Iron Circus Comics',
         why=('Fantasía surrealista salida de un webcomic de culto: un pequeño ser y una máquina eterna cruzan un mundo rarísimo para cumplir una profecía. 456 páginas.',
              'Surreal fantasy from a cult webcomic: a small creature and an ageless machine cross a very strange world to fulfil a prophecy. 456 pages.'),
         buy=[('Iron Circus Comics', 'https://store.ironcircus.com/products/rice-boy-pdf-ebook-2', 'PDF sin DRM', 'DRM-free PDF', 'desde US$15', 'from US$15')]),
    dict(id='crow', title='As the Crow Flies', by='Melanie Gillman · Iron Circus',
         credit='© Melanie Gillman / Iron Circus Comics',
         why=('Novela gráfica dibujada con lápices de colores: una chica queer en un campamento cristiano de montaña. Mención de honor del premio Stonewall.',
              'A graphic novel drawn in colored pencil: a queer girl at a Christian mountain camp. A Stonewall Honor Book.'),
         buy=[('Iron Circus Comics', 'https://store.ironcircus.com/products/as-the-crow-flies', 'PDF sin DRM', 'DRM-free PDF', 'desde US$15', 'from US$15')]),
    dict(id='skull', title='The Girl Who Married a Skull and Other African Stories', by='Faith Erin Hicks, Carla Speed McNeil y más · Iron Circus|Faith Erin Hicks, Carla Speed McNeil and more · Iron Circus',
         credit='© Iron Circus Comics y sus autores|© Iron Circus Comics and its creators',
         why=('15 cuentos tradicionales africanos contados por 15 equipos de autores distintos. Para leer en familia.',
              '15 traditional African folktales told by 15 different creative teams. Great for reading as a family.'),
         buy=[('Iron Circus Comics', 'https://store.ironcircus.com/products/girl-who-married-a-skull', 'PDF sin DRM', 'DRM-free PDF', 'desde US$8', 'from US$8')]),
    dict(id='halo', title='The Ballad of Halo Jones', by='Alan Moore, Ian Gibson · 2000 AD',
         credit='© Rebellion / 2000 AD',
         why=('La space opera de Alan Moore antes de Watchmen: una chica común que se escapa a recorrer la galaxia.',
              'Alan Moore\'s space opera from before Watchmen: an ordinary girl who escapes to see the galaxy.'),
         buy=[('Tienda de 2000 AD|2000 AD shop', 'https://shop.2000ad.com/catalogue/GRN783', 'CBZ y PDF, edición a color', 'CBZ and PDF, full colour edition', 'US$9.99', 'US$9.99'),
              ('DriveThruComics', 'https://www.drivethrucomics.com/en/product/64310/the-ballad-of-halo-jones',
               'PDF con marca de agua, blanco y negro', 'Watermarked PDF, black and white', 'US$10.99', 'US$10.99')],
         note=('Por derechos, no se vende en todos los países.', 'Due to rights, it is not sold in every country.')),
    dict(id='monstress', title='Monstress vol. 1: Awakening', by='Marjorie Liu, Sana Takeda · Image',
         credit='© Marjorie Liu, Sana Takeda / Image Comics',
         why=('Fantasía oscura con arte deco y monstruos, ganadora de varios Eisner. Visualmente, de lo más bonito que hay.',
              'Dark fantasy with art deco and monsters, winner of several Eisners. Visually, one of the most beautiful comics out there.'),
         buy=[('Sweet Shop', 'https://sweetshop.app/comics/monstress-vol-1-tp', 'PDF sin DRM, se descarga dentro de su app', 'DRM-free PDF, downloaded inside its app',
               'precio de portada US$9.99', 'cover price US$9.99')],
         note=('Para mayores de 16. Sweet Shop vende dentro de su app (iOS y Android); compras ahí y bajas el PDF.', 'For ages 16+. Sweet Shop sells inside its app (iOS and Android); buy there and download the PDF.')),
    dict(id='euro', title='European Comics Showcase', by='Ablaze y NBM|Ablaze and NBM',
         credit='Portada de Animal Castle © Xavier Dorison, Félix Delep / Ablaze|Animal Castle cover © Xavier Dorison, Félix Delep / Ablaze',
         why=('39 cómics europeos en inglés, de Animal Castle a Cocaine Coast de Luis Bustos, con obras de Conxita Herrero y Maria Llovet.',
              '39 European comics in English, from Animal Castle to Luis Bustos\'s Cocaine Coast, plus work by Conxita Herrero and Maria Llovet.'),
         buy=[('Humble Bundle', 'https://www.humblebundle.com/books/european-comics-showcase-ablaze-and-nbm-books', 'CBZ y PDF', 'CBZ and PDF',
               '3 cómics por US$5, los 39 por US$20', '3 comics for US$5, all 39 for US$20')],
         deadline=('Hasta el 24 de diciembre', 'Until December 24'),
         note=('Humble te deja comprarlo como regalo al pagar.', 'Humble lets you buy it as a gift at checkout.')),
    dict(id='poorcraft', title='Poorcraft', by='C. Spike Trotman, Diana Nock · Iron Circus',
         credit='© C. Spike Trotman / Iron Circus Comics',
         why=('Una guía en cómic para vivir bien gastando poco. El regalo perfecto para la cuesta de enero.',
              'A comic guide to living well on less. The perfect gift for January.'),
         buy=[('Iron Circus Comics', 'https://store.ironcircus.com/products/poorcraft', 'ebook en PDF', 'PDF ebook', 'desde US$5', 'from US$5')]),
  ]),
  ('espanol', ('En español', 'In Spanish'), [
    dict(id='privateeye', title='Panel Syndicate: The Private Eye, Friday, Universe!', wide=True,
         by='Brian K. Vaughan, Marcos Martín, Ed Brubaker, Albert Monteys',
         credit='Portada de The Private Eye © Brian K. Vaughan, Marcos Martín / Panel Syndicate|The Private Eye cover © Brian K. Vaughan, Marcos Martín / Panel Syndicate',
         why=('Cómics de autor de primer nivel, sin DRM y a lo que tú quieras pagar. Muchos de sus títulos también vienen en español.',
              'Top-tier creator-owned comics, DRM-free and pay what you want. Many of their titles also come in Spanish.'),
         buy=[('Panel Syndicate', 'https://panelsyndicate.com/', 'PDF, CBZ y CBR', 'PDF, CBZ and CBR', 'pagas lo que quieras', 'pay what you want')],
         note=('Revisa el idioma en la página de cada título.', 'Check the language on each title\'s page.')),
  ]),
]

# Lesser-known picks get a "Hidden gem" badge (page and carousel).
GEMS = ('riceboy', 'crow', 'skull')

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
    if p['id'] in GEMS:
        dl = f'<p class="dl gem">{t("Joya escondida", "Hidden gem")}</p>' + dl
    note = f'<p class="nt">{t(*map(html.escape, p["note"]))}</p>' if p.get('note') else ''
    cls = 'pick wide' if p.get('wide') else 'pick'
    return f'''<article class="{cls}" id="{p['id']}">
<figure><img src="img/regalos/{p['id']}-v1.webp" alt="{html.escape(p['title'])}" loading="lazy" decoding="async"><figcaption>{both(p['credit'])}</figcaption></figure>
<div class="tx">{dl}<h3>{html.escape(p['title'])}</h3><p class="by">{both(p['by'])}</p>
<p>{t(*map(html.escape, p['why']))}</p>
<p class="wh">{t('Dónde comprarlo', 'Where to buy')}</p><ul>{buys}</ul>{note}</div>
</article>'''

body = ''.join(f'<section id="{sid}"><h2>{t(*h)}</h2>' + ''.join(card(p) for p in picks) + '</section>' for sid, h, picks in SECTIONS)

ld = json.dumps({"@context": "https://schema.org", "@type": "ItemList", "author": {"@type": "Person", "name": "Joaquin Barroso"}, "name": "Guía de regalos de cómics 2026 · Pulp Reader",
                 "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": p['title'], "url": p['buy'][0][1]}
                                     for i, p in enumerate(p for _, _, ps in SECTIONS for p in ps)]}, ensure_ascii=False)

TITLE_ES, TITLE_EN = 'Guía de regalos de cómics 2026', 'Comics gift guide 2026'
page = f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE_ES} · Pulp Reader</title>
<meta name="description" content="Cómics para regalar esta Navidad que se venden sin DRM, en PDF o CBZ, y dónde comprarlos legalmente. Una recomendación de Pulp Reader.">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com">
<meta name="theme-color" content="#07060f">
<meta name="color-scheme" content="dark">
<link rel="canonical" href="https://pulpreader.com/regalos">
<meta property="og:title" content="{TITLE_ES} · Pulp Reader">
<meta property="og:description" content="Cómics sin DRM para regalar esta Navidad y dónde comprarlos legalmente.">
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
.kick{{color:var(--pk);font-weight:800;font-size:13px;letter-spacing:.22em;text-transform:uppercase;margin:0 0 8px}}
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
.dl.gem{{background:var(--cy);color:#07060f}}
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
<p class="kick">{t('Navidad 2026', 'Holidays 2026')}</p>
<h1>{t(TITLE_ES, TITLE_EN)}</h1>
<p class="lede">{t('Cómics para regalar (o regalarte) que se venden <b>sin DRM</b>, en PDF o CBZ, para leerlos en Pulp Reader o en el lector que quieras. Son nuestra recomendación: se compran directo en cada tienda.', 'Comics to give (or keep) that are sold <b>DRM-free</b>, as PDF or CBZ, to read in Pulp Reader or any reader you like. These are our picks: you buy them straight from each store.')}</p>
<p class="upd">{t(f'Tiendas y precios revisados el {CHECKED_ES}. Pueden cambiar.', f'Stores and prices checked on {CHECKED_EN}. They may change.')}</p>
<div class="pills">{''.join(f'<a href="#{sid}">{t(*h)}</a>' for sid, h, _ in SECTIONS)}</div>
{body}
<div class="box"><h2>{t('¿Ya lo compraste?', 'Already bought it?')}</h2>
<p>{t('Descarga el PDF o CBZ y ábrelo en Pulp Reader: todos tus cómics en una sola biblioteca, compres donde compres.', 'Download the PDF or CBZ and open it in Pulp Reader: all your comics in one library, wherever you buy them.')}</p>
<a class="cta" href="https://app.pulpreader.com/">{t('Abrir Pulp Reader', 'Open Pulp Reader')}</a></div>
<div class="author"><img src="img/autor/joaquin-v1.webp" alt="Joaquin Barroso" width="88" height="88"><div><p class="al">{t('Guía hecha por', 'Guide by')}</p><p class="an">Joaquin Barroso</p><p class="ad">{t('Lector y coleccionista de cómics por más de 37 años.', 'Comics reader and collector for more than 37 years.')}</p></div></div>
<p class="fine">{t('Pulp Reader no vende ni distribuye cómics y no gana comisión por estas recomendaciones. Las portadas se muestran solo para identificar cada libro y pertenecen a sus autores y editoriales.', 'Pulp Reader does not sell or distribute comics and earns no commission from these picks. Covers are shown only to identify each book and belong to their creators and publishers.')} <a href="/#donde-conseguir">{t('Más tiendas legales', 'More legal stores')}</a>.</p>
</div></main>
<footer><div class="wrap">© 2026 Pulp Reader · <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a></div></footer>
</body></html>
'''
open(OUT, 'w').write(page)
print('wrote', os.path.abspath(OUT))
