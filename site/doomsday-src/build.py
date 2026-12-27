# Builds site/doomsday.html: free guide of comics to read before Avengers: Doomsday (Dec 18, 2026). ES + EN.
# Edit PICKS below and run: python3 site/doomsday-src/build.py
# Picks = Marvel and WEBTOON's official "Doom Before Doomsday" list (Dec 2026) plus Secret Wars (2015), our addition.
# Images: official covers and short excerpts of official press previews only, credited; no movie stills.
# The same content ships as a comic-style PDF/CBZ in site/descargas/ (Spanish and English editions; generator kept in the project files: comic-doom3.js).
import os, html, json

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'doomsday.html')
CHECKED_ES, CHECKED_EN = '15 de diciembre de 2026', 'December 15, 2026'
APP = 'https://www.marvelcomicsapp.com/promotion/doomsday26'
E = html.escape

def t(es, en):
    return f'<span class="es">{es}</span><span class="en">{en}</span>'

ROLE = {'w': ('Guion', 'Writer'), 's': ('Historia', 'Story'), 'a': ('Dibujo', 'Art'), 'p': ('Lápices', 'Pencils'),
        'i': ('Tintas', 'Inks'), 'c': ('Color', 'Colors'), 'v': ('Portadas', 'Covers')}
SECS = [('origen', ('Quién es Doom', 'Who Doom is'), ('Los clásicos para entender al personaje.', 'The classics that explain the character.')),
        ('hoy', ('Doom hoy', 'Doom today'), ('El Doom que manda en el Marvel actual.', 'The Doom running today\'s Marvel.')),
        ('curso', ('Series en curso', 'Ongoing series'), ('Lo que se sigue publicando.', 'What is still coming out.'))]

# id (img/doomsday/<id>-v2.webp), sec, title, meta (es, en), team [(role key, names)], va / why / peli (es, en), optional badge, int (interior art)
PICKS = [
 dict(id='books', sec='origen', title='Books of Doom', meta=('2005 · 6 números', '2005 · 6 issues'), badge=('Empieza aquí', 'Start here'),
      team=[('w', 'Ed Brubaker'), ('p', 'Pablo Raimondi'), ('i', 'Mark Farmer'), ('c', 'Brian Reber')],
      va=('Doom cuenta su propia vida: la infancia en Latveria, la muerte de su madre hechicera, la universidad junto a Reed Richards, el experimento que le marcó la cara y el regreso para tomar el trono.',
          'Doom tells his own life story: childhood in Latveria, the death of his sorceress mother, college alongside Reed Richards, the experiment that scarred his face and the return to take the throne.'),
      why=('Brubaker lo escribe como una biografía contada por el propio Victor, y por eso terminas entendiendo por qué Doom está convencido de ser el héroe de la historia. Es autoconclusiva: no necesitas haber leído nada antes.',
           'Brubaker writes it as a biography narrated by Victor himself, so you end up understanding why Doom is convinced he is the hero of the story. It is self-contained: you do not need to have read anything first.'),
      peli=('Es la base para entender qué mueve a Victor von Doom antes de verlo en pantalla.', 'The foundation for understanding what drives Victor von Doom before you see him on screen.')),
 dict(id='emperor', sec='origen', title='Emperor Doom', meta=('1987 · novela gráfica', '1987 · graphic novel'),
      team=[('w', 'David Michelinie'), ('s', 'Mark Gruenwald, David Michelinie, Jim Shooter'), ('a', 'Bob Hall'), ('i', 'Keith Williams')],
      va=('Doom usa el poder del Hombre Púrpura para controlar la mente de toda la humanidad. Y gana. Bajo su mando se acaban las guerras y el hambre. Solo Wonder Man queda libre para despertar a los Vengadores.',
          'Doom uses the Purple Man\'s power to control the mind of all humanity. And he wins. Under his rule war and hunger end. Only Wonder Man is left free to wake the Avengers.'),
      why=('Es la historia que mejor plantea la gran pregunta del personaje: ¿y si el mundo de verdad estuviera mejor con Doom al mando? Es corta, se lee de una sentada y sigue igual de vigente casi 40 años después.',
           'It is the story that best asks the character\'s big question: what if the world really were better off with Doom in charge? It is short, a one-sitting read, and just as relevant almost 40 years later.'),
      peli=('Los Vengadores contra un Doom que ya ganó: justo el tipo de amenaza que promete la película.', 'The Avengers against a Doom who has already won: exactly the kind of threat the movie promises.')),
 dict(id='sw', sec='origen', title='Secret Wars', meta=('2015 · 9 números', '2015 · 9 issues'), badge=('Nuestra adición', 'Our addition'), int='sw',
      team=[('w', 'Jonathan Hickman'), ('a', 'Esad Ribić'), ('c', 'Ive Svorcina'), ('v', 'Alex Ross')],
      va=('El multiverso muere. Doom rescata lo que queda y lo une en un solo planeta, Battleworld, donde reina como Dios Emperador con Doctor Strange a su lado. Hasta que aparecen sobrevivientes que recuerdan cómo era todo.',
          'The multiverse dies. Doom salvages what is left and fuses it into a single planet, Battleworld, where he rules as God Emperor with Doctor Strange at his side. Until survivors show up who remember how things used to be.'),
      why=('No está en la lista oficial de Marvel, pero para nosotros es indispensable: es el Doom más grande que se ha escrito y Ribić lo dibuja como una pintura épica. Cierra la etapa de Hickman, aunque se disfruta sola.',
           'It is not on Marvel\'s official list, but for us it is essential: this is the biggest Doom ever written and Ribić draws it like an epic painting. It closes Hickman\'s run, yet it works on its own.'),
      peli=('El colapso del multiverso es el corazón de Doomsday, y la película que sigue se llama Avengers: Secret Wars.', 'The collapse of the multiverse is the heart of Doomsday, and the next movie is called Avengers: Secret Wars.')),
 dict(id='infamous', sec='origen', title='Infamous Iron Man', meta=('2016 · 12 números', '2016 · 12 issues'),
      team=[('w', 'Brian Michael Bendis'), ('a', 'Alex Maleev'), ('c', 'Matt Hollingsworth')],
      va=('Después de Secret Wars, Victor tiene el rostro curado y Tony Stark está fuera de combate. Así que Doom decide ocupar su lugar y ser Iron Man. El problema: nadie le cree, empezando por la Mole.',
          'After Secret Wars, Victor\'s face is healed and Tony Stark is out of action. So Doom decides to take his place and be Iron Man. The problem: nobody believes him, starting with the Thing.'),
      why=('Bendis y Maleev (la dupla de Daredevil) hacen un cómic sombrío y elegante sobre una sola pregunta: ¿puede cambiar alguien como Doom? Es la cara más humana del personaje.',
           'Bendis and Maleev (the Daredevil team) deliver a moody, elegant comic about a single question: can someone like Doom change? It is the character at his most human.'),
      peli=('Robert Downey Jr., el Iron Man del cine, ahora es Doom. Este cómic ya había cruzado a los dos personajes.', 'Robert Downey Jr., the movies\' Iron Man, is now Doom. This comic had already crossed the two characters.')),
 dict(id='drdoom', sec='origen', title='Doctor Doom', meta=('2019 · 10 números', '2019 · 10 issues'),
      team=[('w', 'Christopher Cantwell'), ('a', 'Salvador Larroca'), ('c', 'Guru-eFX')],
      va=('Un atentado terrible sacude al mundo y todas las pruebas apuntan a Latveria. Doom pierde el trono, huye y tiene que limpiar su nombre, mientras lo persiguen visiones de la vida feliz que nunca tuvo.',
          'A terrible attack shakes the world and all the evidence points at Latveria. Doom loses his throne, goes on the run and has to clear his name, haunted by visions of the happy life he never had.'),
      why=('Es un thriller político con humor seco y un Doom vulnerable sin dejar de ser Doom. Cantwell viene de la televisión (Halt and Catch Fire) y se nota en el ritmo: cada número te deja queriendo el siguiente.',
           'A political thriller with dry humor and a Doom who is vulnerable without ceasing to be Doom. Cantwell comes from TV (Halt and Catch Fire) and the pacing shows it: every issue leaves you wanting the next.'),
      peli=('Muestra a Doom como jefe de Estado, con aliados, enemigos y un país que defender.', 'It shows Doom as a head of state, with allies, enemies and a country to defend.')),
 dict(id='owud', sec='hoy', title='One World Under Doom', meta=('2025 · 9 números', '2025 · 9 issues'), int='owud',
      team=[('w', 'Ryan North'), ('a', 'R.B. Silva'), ('c', 'David Curiel'), ('v', 'Ben Harvey')],
      va=('Doom ya es el Hechicero Supremo y se proclama emperador del mundo. Lo peor para los héroes: cumple lo que promete, con salud y educación gratis para todos. ¿Cómo convences al planeta de que eso está mal?',
          'Doom is now Sorcerer Supreme and proclaims himself emperor of the world. The worst part for the heroes: he delivers, with free healthcare and education for all. How do you convince the planet that this is wrong?'),
      why=('Es el gran evento reciente de Marvel y el Doom más parecido en escala al de la película. Ryan North lo llena de ideas y Silva lo dibuja espectacular. Piensa en Emperor Doom, pero a lo grande y en el Marvel de hoy.',
           'It is Marvel\'s big recent event and the Doom closest in scale to the movie\'s. Ryan North packs it with ideas and Silva draws it spectacularly. Think Emperor Doom, but huge and set in today\'s Marvel.'),
      peli=('Es lo más cercano en tono a lo que promete Doomsday: Doom al mando de todo.', 'The closest in tone to what Doomsday promises: Doom in charge of everything.')),
 dict(id='allonone', sec='hoy', title='Doom All-On-One', meta=('2026 · especial', '2026 · special'),
      team=[('w', 'Al Ewing'), ('a', 'Alessandro Cappuccio'), ('c', 'Rachelle Rosenberg')],
      va=('Doom baja al infierno para rescatar el alma de su madre, Cynthia von Doom, y reta al mismísimo Mefisto. Todo contado en cincuenta páginas de batalla a pantalla completa.',
          'Doom descends into Hell to rescue the soul of his mother, Cynthia von Doom, and challenges Mephisto himself. All told in fifty full-screen battle pages.'),
      why=('Es un experimento visual: cada página es una sola imagen panorámica, ideal para leer en tableta. Y toca la herida que explica al personaje: su madre, la misma que conociste en Books of Doom.',
           'It is a visual experiment: every page is a single widescreen image, ideal for reading on a tablet. And it touches the wound that explains the character: his mother, the one you met in Books of Doom.'),
      peli=('Mefisto ya debutó en el MCU (Ironheart) y la magia de Doom viene de esta historia familiar.', 'Mephisto has already debuted in the MCU (Ironheart), and Doom\'s magic comes from this family story.')),
 dict(id='strange', sec='hoy', title='Challenges of Doom: Doctor Strange', meta=('2026 · número único', '2026 · one-shot'),
      team=[('w', 'Al Ewing'), ('a', 'Christian Rosado'), ('c', 'Giada Marchisio')],
      va=('Doom contra Doctor Strange: el hombre que se quedó con el título de Hechicero Supremo frente al que lo llevó durante décadas. Magia contra magia.',
          'Doom versus Doctor Strange: the man who took the title of Sorcerer Supreme against the one who held it for decades. Magic against magic.'),
      why=('Es un número único: se lee en quince minutos y no requiere contexto. Perfecto si quieres probar el tono de Al Ewing antes de lanzarte a una serie larga.',
           'It is a one-shot: a fifteen-minute read that needs no context. Perfect if you want to sample Al Ewing\'s tone before committing to a long series.'),
      peli=('Doom y Strange tienen una relación larga y complicada en los cómics, y Secret Wars gira alrededor de ella.', 'Doom and Strange have a long, complicated relationship in the comics, and Secret Wars revolves around it.')),
 dict(id='spidey', sec='hoy', title='Challenges of Doom: Spider-Man', meta=('2026 · número único', '2026 · one-shot'),
      team=[('w', 'Al Ewing'), ('a', 'David Messina'), ('c', 'Rain Beredo')],
      va=('Doom intenta reclutar a Spider-Man. Peter Parker, por supuesto, tiene otra opinión, y varias bromas al respecto.',
          'Doom tries to recruit Spider-Man. Peter Parker, of course, has other ideas, and several jokes about it.'),
      why=('Es el más ligero y divertido de la lista. Un número único que funciona como descanso entre tanto drama imperial y muestra el lado manipulador de Doom.',
           'The lightest, funniest book on the list. A one-shot that works as a breather between all the imperial drama and shows Doom\'s manipulative side.'),
      peli=('El contraste entre el héroe de barrio y el tirano que quiere el mundo, justo antes de que compartan universo en el cine.', 'The contrast between the neighborhood hero and the tyrant who wants the world, right before they share a universe on screen.')),
 dict(id='ff', sec='curso', title='Fantastic Four', meta=('2025 · en curso (19 números)', '2025 · ongoing (19 issues)'),
      team=[('w', 'Ryan North'), ('p', 'Humberto Ramos'), ('i', 'Victor Olazaba'), ('c', 'Edgar Delgado')],
      va=('La serie actual de la Primera Familia de Marvel arranca con los cuatro dispersos en cuatro épocas distintas de la historia, intentando encontrarse.',
          'The current series of Marvel\'s First Family opens with the four scattered across four different eras of history, trying to find each other.'),
      why=('Es la mejor puerta de entrada actual a los 4 Fantásticos: ciencia ficción con corazón y el dibujo lleno de energía del mexicano Humberto Ramos. Sin Reed Richards no se entiende a Doom.',
           'The best current way into the Fantastic Four: science fiction with heart and the high-energy art of Mexico\'s Humberto Ramos. You cannot understand Doom without Reed Richards.'),
      peli=('Reed y Sue (Pedro Pascal y Vanessa Kirby) están en Doomsday. Esta es su serie de hoy.', 'Reed and Sue (Pedro Pascal and Vanessa Kirby) are in Doomsday. This is their series today.')),
 dict(id='doomquest', sec='curso', title='Doomquest', meta=('2026 · en curso (10 números)', '2026 · ongoing (10 issues)'), int='doomquest',
      team=[('w', 'Ryan North'), ('a', 'Francesco Mobili'), ('c', 'Frank D’Armata'), ('v', 'Alex Ross')],
      va=('Tras One World Under Doom, Victor salta por el tiempo ocupando cuerpos ajenos (hasta el de Sue Storm) en una cruzada de puro ego: demostrar que él «optimiza» la historia mejor que Reed Richards.',
          'After One World Under Doom, Victor leaps through time inhabiting other people\'s bodies (even Sue Storm\'s) on a pure-ego crusade: proving he can "optimize" history better than Reed Richards.'),
      why=('Es la continuación directa de One World Under Doom y la serie de Doom que se está publicando ahora mismo. Cada número visita una época distinta del Universo Marvel.',
           'The direct follow-up to One World Under Doom and the Doom series coming out right now. Every issue visits a different era of the Marvel Universe.'),
      peli=('Viajes en el tiempo y un Doom obsesionado con corregir la realidad a su manera.', 'Time travel and a Doom obsessed with fixing reality his way.')),
 dict(id='bpnamor', sec='curso', title='Black Panther & Namor: Doomed', meta=('2026 · en curso (5 números)', '2026 · ongoing (5 issues)'),
      team=[('w', 'Ethan S. Parker, Griffin Sheridan'), ('a', 'Stefano Nesi'), ('c', 'Jesus Aburtov')],
      va=('Black Panther y Namor, dos reyes que no se soportan, tienen que viajar juntos al infierno. Ahí los espera el alma errante de Doctor Doom.',
          'Black Panther and Namor, two kings who cannot stand each other, have to travel to Hell together. Waiting there is the wandering soul of Doctor Doom.'),
      why=('Tres monarcas en una misma historia: T’Challa, Namor y Doom. Es corta (cinco números) y muestra cómo ve el resto de la realeza de Marvel al rey de Latveria.',
           'Three monarchs in one story: T’Challa, Namor and Doom. It is short (five issues) and shows how the rest of Marvel\'s royalty sees the king of Latveria.'),
      peli=('Wakanda y Talokan también tienen cuentas pendientes en el cine.', 'Wakanda and Talokan have unfinished business on screen too.')),
]
N = len(PICKS)

def card(i, p):
    team = ''.join(f'<li><span>{t(*ROLE[r])}</span>{E(n)}</li>' for r, n in p['team'])
    badge = f'<span class="bdg">{t(*p["badge"])}</span>' if p.get('badge') else ''
    art = (f'<figure class="art"><img src="img/doomsday/{p["int"]}-int-v1.webp" alt="" loading="lazy" decoding="async">'
           f'<figcaption>{t("Arte interior · preview oficial © Marvel", "Interior art · official preview © Marvel")}</figcaption></figure>') if p.get('int') else ''
    return f'''<article class="pick{' flip' if i % 2 else ''}" id="{p['id']}">
<div class="no" aria-hidden="true">{i + 1:02d}</div>
<figure class="cov"><img src="img/doomsday/{p['id']}-v2.webp" alt="{E(p['title'])}" width="560" height="861" loading="lazy" decoding="async"><figcaption>{t('Portada', 'Cover')} © Marvel</figcaption></figure>
<div class="tx"><p class="mt">{i + 1:02d} / {N} · {t(*p['meta'])}{badge}</p><h3>{E(p['title'])}</h3>
<ul class="team" aria-label="Equipo creativo">{team}</ul>
<div class="blk"><h4>{t('¿De qué se trata?', 'What is it about?')}</h4><p>{t(*map(E, p['va']))}</p></div>
<div class="blk why"><h4>{t('Por qué lo recomendamos', 'Why we recommend it')}</h4><p>{t(*map(E, p['why']))}</p></div>
<div class="blk peli"><h4>{t('Para la película', 'For the movie')}</h4><p>{t(*map(E, p['peli']))}</p></div>
{art}</div>
</article>'''

body = ''
for n, (sid, h, d) in enumerate(SECS):
    cards = ''.join(card(i, p) for i, p in enumerate(PICKS) if p['sec'] == sid)
    body += f'<section id="{sid}"><div class="sh"><span class="sn">0{n + 1}</span><h2>{t(*h)}</h2><p>{t(*d)}</p></div>{cards}</section>'

ld = json.dumps({"@context": "https://schema.org", "@type": "ItemList", "author": {"@type": "Person", "name": "Joaquin Barroso"},
                 "name": "Qué leer antes de Avengers: Doomsday · Pulp Reader",
                 "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": p['title']} for i, p in enumerate(PICKS)]}, ensure_ascii=False)
TITLE_ES, TITLE_EN = 'Qué leer antes de Avengers: Doomsday', 'What to read before Avengers: Doomsday'
PDF, CBZ = 'descargas/que-leer-antes-de-doomsday.pdf', 'descargas/que-leer-antes-de-doomsday.cbz'
PDF_EN, CBZ_EN = 'descargas/what-to-read-before-doomsday.pdf', 'descargas/what-to-read-before-doomsday.cbz'
fan = ''.join(f'<img class="f{k}" src="img/doomsday/{i}-v2.webp" alt="" width="560" height="861">' for k, i in enumerate(('owud', 'sw', 'books')))

page = f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{TITLE_ES} · Pulp Reader</title>
<meta name="description" content="Guía gratis: 12 cómics de Doctor Doom para leer antes de Avengers: Doomsday. Equipo creativo, de qué se trata cada uno, por qué lo recomendamos y dónde leerlos. También en PDF y CBZ.">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com">
<meta name="theme-color" content="#07060f">
<meta name="color-scheme" content="dark">
<link rel="canonical" href="https://pulpreader.com/doomsday">
<meta property="og:title" content="{TITLE_ES} · Pulp Reader">
<meta property="og:description" content="12 cómics de Doctor Doom para llegar listo al estreno: quién los hizo, de qué se tratan y por qué los recomendamos.">
<meta property="og:image" content="https://pulpreader.com/og-v2.png">
<link rel="icon" href="favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<script>(function(){{var l=null;try{{l=new URLSearchParams(location.search).get('lang')}}catch(e){{}}if(l!=='es'&&l!=='en'){{try{{l=localStorage.getItem('pulp.lang')}}catch(e){{}}}}if(l!=='es'&&l!=='en')l='es';document.documentElement.lang=l;window.setLang=function(x){{try{{localStorage.setItem('pulp.lang',x)}}catch(e){{}}document.documentElement.lang=x;document.title=(x==='en'?{TITLE_EN!r}:{TITLE_ES!r})+' · Pulp Reader'}};if(l==='en')document.title={TITLE_EN!r}+' · Pulp Reader'}})();</script>
<script type="application/ld+json">{ld}</script>
<style>
@font-face{{font-family:"Hanken Grotesk";src:url(fonts/hanken-grotesk-latin.woff2) format("woff2");font-weight:100 900;font-display:swap}}
@font-face{{font-family:"Dela Gothic One";src:url(fonts/dela-gothic-one-sub.woff2) format("woff2");font-display:swap}}
:root{{--bg:#07060f;--card:#0e0a1e;--ink:#eef9ff;--mut:#a3abcf;--line:#262c50;--cy:#3ef3ff;--pk:#ff3fb4;--yl:#ffe94a;--gr:#5bff9c}}
*{{box-sizing:border-box}}html{{scroll-behavior:smooth;-webkit-text-size-adjust:100%}}
@media (prefers-reduced-motion:reduce){{html{{scroll-behavior:auto}}*,*::before,*::after{{animation:none!important;transition:none!important}}}}
:root[lang=es] .en,:root[lang=en] .es{{display:none!important}}
body{{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif;overflow-x:clip}}
body::after{{content:"";position:fixed;inset:0;pointer-events:none;z-index:50;background:repeating-linear-gradient(transparent 0 3px,#0000001f 3px 4px);mix-blend-mode:multiply}}
a{{color:var(--cy)}}a:focus-visible,button:focus-visible{{outline:2px solid var(--cy);outline-offset:3px}}
.wrap{{max-width:1080px;margin:0 auto;padding:0 22px}}
.dela{{font-family:"Dela Gothic One","Hanken Grotesk",sans-serif;font-weight:400}}
header{{position:sticky;top:0;z-index:20;background:#07060fd9;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-bottom:1px solid #3ef3ff2e}}
header .wrap{{display:flex;align-items:center;gap:18px;height:60px}}
.home{{display:inline-flex;align-items:center;gap:9px;font:700 22px/1 "Hanken Grotesk",sans-serif;color:#fff;text-decoration:none;letter-spacing:-.03em}}.home svg{{width:23px;height:30px;flex:none}}
nav{{display:flex;gap:16px;font-size:15px;font-weight:600}}nav a{{color:var(--mut);text-decoration:none}}nav a:hover{{color:#fff}}
@media (max-width:640px){{nav{{display:none}}}}
.lang{{margin-left:auto;display:flex;border:1.5px solid var(--line);border-radius:99px;overflow:hidden}}.lang button{{all:unset;cursor:pointer;font:700 13px/1 inherit;padding:8px 11px;color:var(--mut)}}
:root[lang=es] .lang button:first-child,:root[lang=en] .lang button:last-child{{color:var(--bg);background:var(--cy)}}
.btn{{display:inline-flex;align-items:center;gap:8px;font:800 16px/1 "Hanken Grotesk",sans-serif;text-decoration:none;border-radius:99px;padding:15px 24px;border:2px solid var(--pk);background:var(--pk);color:var(--bg);box-shadow:0 0 22px #ff3fb455;transition:transform .15s,box-shadow .15s}}
.btn:hover{{transform:translateY(-1px);box-shadow:0 0 30px #ff3fb488}}.btn.ghost{{background:transparent;color:var(--cy);border-color:var(--cy);box-shadow:0 0 16px #3ef3ff33}}
/* hero */
.hero{{position:relative;overflow:hidden;padding:60px 0 84px;isolation:isolate;border-bottom:1px solid #ff3fb440}}
.hero::before{{content:"";position:absolute;inset:0;z-index:-2;background:radial-gradient(60% 55% at 78% 30%,#5bff9c1c,transparent 70%),radial-gradient(50% 50% at 12% 18%,#ff3fb41c,transparent 70%)}}
.floor{{position:absolute;left:-25%;right:-25%;bottom:-2px;height:44%;z-index:-1;background-image:linear-gradient(#5bff9c59 1.5px,transparent 1.5px),linear-gradient(90deg,#5bff9c59 1.5px,transparent 1.5px);background-size:64px 46px;transform:perspective(420px) rotateX(62deg);transform-origin:50% 100%;-webkit-mask-image:linear-gradient(transparent,#000 70%);mask-image:linear-gradient(transparent,#000 70%);animation:run 2.2s linear infinite}}
@keyframes run{{to{{background-position:0 46px}}}}
.hero .wrap{{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:40px;align-items:center}}
.kick{{display:inline-flex;align-items:center;gap:10px;font-weight:700;font-size:13.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--gr);border:1px solid #5bff9c66;border-radius:99px;padding:6px 14px 6px 10px;background:#5bff9c0f;margin:0}}
.kick i{{width:8px;height:8px;border-radius:50%;background:var(--yl);box-shadow:0 0 10px var(--yl);animation:blink 1.6s steps(2) infinite}}@keyframes blink{{50%{{opacity:.25}}}}
h1{{font:400 clamp(30px,4.6vw,50px)/1.05 "Dela Gothic One","Hanken Grotesk",sans-serif;margin:20px 0 16px;text-wrap:balance}}
h1 b{{display:block;font-weight:400;font-size:min(5.2vw,68px);line-height:1;color:var(--gr);text-shadow:0 0 28px #5bff9c80,4px 4px 0 #ff3fb4}}
.lede{{font-size:19px;color:#d7dcf3;max-width:560px;margin:0 0 22px}}
.cta{{display:flex;gap:12px;flex-wrap:wrap;align-items:center}}
.cta>span{{display:contents}}
.tip{{font-size:14.5px;color:var(--mut);margin:14px 0 0;max-width:520px}}.tip b{{color:var(--yl)}}
.by{{display:flex;align-items:center;gap:12px;margin-top:22px;font-size:15px;color:#d7dcf3}}.by img{{width:46px;height:46px;border-radius:50%;box-shadow:0 0 0 2px var(--yl)}}.by b{{display:block;color:#fff}}
.fan{{position:relative;height:440px}}
.fan img{{position:absolute;top:20px;left:50%;width:250px;height:auto;border-radius:8px;border:2px solid #fff2;box-shadow:0 24px 60px #000c,0 0 34px #3ef3ff40}}
.fan .f0{{transform:translateX(-105%) rotate(-11deg);top:54px}}.fan .f1{{transform:translateX(-50%);z-index:2;width:270px;box-shadow:0 24px 60px #000c,0 0 44px #ff3fb466}}.fan .f2{{transform:translateX(5%) rotate(11deg);top:54px}}
@media (max-width:900px){{.hero .wrap{{grid-template-columns:minmax(0,1fr)}}h1 b{{font-size:min(10.5vw,68px)}}.hero{{padding-top:38px}}.fan{{height:330px;order:-1}}.fan img{{width:170px}}.fan .f1{{width:186px}}}}
/* quick route */
.quick{{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:34px 0 0}}
.quick a{{display:block;text-decoration:none;color:var(--ink);border:1px solid var(--line);background:var(--card);padding:16px 18px;clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px))}}
.quick a:hover{{border-color:var(--cy)}}.quick small{{display:block;color:var(--cy);font-weight:800;font-size:12px;letter-spacing:.16em;text-transform:uppercase}}.quick b{{font:400 19px/1.2 "Dela Gothic One",sans-serif}}.quick span.d{{display:block;color:var(--mut);font-size:14.5px}}
.qh{{font-weight:800;font-size:13px;letter-spacing:.2em;text-transform:uppercase;color:var(--yl);margin:40px 0 0}}
@media (max-width:700px){{.quick{{grid-template-columns:1fr}}}}
.pills{{position:sticky;top:60px;z-index:15;display:flex;gap:8px;overflow-x:auto;padding:12px 0;margin-top:28px;background:linear-gradient(var(--bg) 75%,transparent)}}
.pills a{{flex:none;font-size:14px;font-weight:700;text-decoration:none;border:1px solid var(--line);border-radius:99px;padding:6px 13px;color:#d7dcf3;background:var(--bg)}}.pills a:hover{{border-color:var(--pk);color:#fff}}
/* sections */
section{{scroll-margin-top:120px}}
.sh{{display:grid;grid-template-columns:auto 1fr;column-gap:18px;align-items:end;margin:64px 0 26px;border-bottom:2px solid var(--pk);padding-bottom:12px;box-shadow:0 14px 18px -18px #ff3fb4}}
.sh .sn{{grid-row:span 2;font:400 74px/.8 "Dela Gothic One",sans-serif;color:transparent;-webkit-text-stroke:2px var(--pk);text-shadow:0 0 22px #ff3fb466}}
.sh h2{{font:400 clamp(26px,4vw,38px)/1.05 "Dela Gothic One",sans-serif;margin:0;text-transform:uppercase}}.sh p{{margin:0;color:var(--mut)}}
.pick{{position:relative;display:grid;grid-template-columns:340px 1fr;gap:34px;background:linear-gradient(135deg,#120c26,#0b0818);border:1px solid var(--line);padding:30px;margin:0 0 30px;scroll-margin-top:120px;clip-path:polygon(0 0,calc(100% - 26px) 0,100% 26px,100% 100%,26px 100%,0 calc(100% - 26px))}}
.pick::before{{content:"";position:absolute;left:0;top:0;width:120px;height:3px;background:var(--cy);box-shadow:0 0 14px var(--cy)}}
.pick::after{{content:"";position:absolute;right:0;bottom:0;width:120px;height:3px;background:var(--pk);box-shadow:0 0 14px var(--pk)}}
.pick.flip{{grid-template-columns:1fr 340px}}.pick.flip .cov{{order:2}}
.no{{position:absolute;right:26px;top:6px;font:400 120px/1 "Dela Gothic One",sans-serif;color:transparent;-webkit-text-stroke:1.5px #3ef3ff3d;pointer-events:none}}
.pick.flip .no{{right:400px}}
.cov{{margin:0;align-self:start;position:sticky;top:124px}}
.cov img{{width:100%;height:auto;display:block;border-radius:6px;box-shadow:0 20px 50px #000b,0 0 0 1px #fff2,0 0 36px #3ef3ff2b}}
figcaption{{font-size:11.5px;color:var(--mut);margin-top:8px}}
.tx{{position:relative;min-width:0}}
.mt{{font-weight:800;font-size:12.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--cy);margin:0 0 6px}}
.bdg{{display:inline-block;margin-left:10px;background:var(--yl);color:var(--bg);border-radius:4px;padding:2px 8px;letter-spacing:.06em}}
.pick h3{{font:400 clamp(26px,3.6vw,38px)/1.08 "Dela Gothic One",sans-serif;margin:0 0 16px;text-shadow:0 0 18px #3ef3ff55}}
.team{{list-style:none;margin:0 0 20px;padding:0;display:flex;flex-wrap:wrap;gap:8px}}
.team li{{border:1px solid #3ef3ff55;background:#3ef3ff0d;border-radius:6px;padding:6px 11px;font-weight:700;font-size:15.5px;line-height:1.25}}
.team li span{{display:block;font-size:10.5px;letter-spacing:.18em;text-transform:uppercase;color:var(--cy);font-weight:800}}
.blk{{margin:0 0 16px}}.blk h4{{font-weight:800;font-size:12.5px;letter-spacing:.18em;text-transform:uppercase;color:var(--mut);margin:0 0 4px}}.blk p{{margin:0}}
.why{{border-left:3px solid var(--pk);padding:2px 0 2px 16px;box-shadow:-10px 0 18px -14px var(--pk)}}.why h4{{color:var(--pk)}}.why p{{font-size:18px;color:#fff}}
.peli{{background:#ffe94a12;border:1px dashed #ffe94a77;border-radius:8px;padding:12px 14px}}.peli h4{{color:var(--yl)}}
.art{{margin:18px 0 0}}.art img{{width:100%;max-height:340px;object-fit:cover;display:block;border-radius:6px;border:1px solid var(--line)}}
@media (max-width:820px){{.pick,.pick.flip{{grid-template-columns:1fr;padding:22px;gap:20px}}.pick.flip .cov{{order:0}}.cov{{position:static;max-width:300px;margin:0 auto}}.no{{display:none}}}}
/* boxes */
.box{{border:1px solid var(--line);padding:24px 26px;margin:34px 0 0;background:linear-gradient(135deg,#3ef3ff10,#ff3fb410);clip-path:polygon(0 0,calc(100% - 20px) 0,100% 20px,100% 100%,20px 100%,0 calc(100% - 20px))}}
.box h2{{font:400 26px/1.1 "Dela Gothic One",sans-serif;margin:0 0 10px}}.box p{{margin:0 0 10px}}
.two{{display:grid;grid-template-columns:1fr 1fr;gap:18px}}@media (max-width:760px){{.two{{grid-template-columns:1fr}}}}
.author{{display:flex;align-items:center;gap:18px;margin:34px 0 0;padding:20px 22px;border:1px solid var(--line);border-radius:14px;background:var(--card)}}.author img{{width:88px;height:88px;border-radius:50%;object-fit:cover;flex:none;box-shadow:0 0 0 3px var(--yl),0 0 22px #ffe94a66}}.author p{{margin:0}}.al{{color:var(--mut);font-size:12.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}}.an{{font:400 24px/1.2 "Dela Gothic One",sans-serif}}.ad{{color:#d7dcf3;font-size:15.5px}}
.fine{{color:var(--mut);font-size:14px;margin:26px 0 60px}}
footer{{border-top:1px solid var(--line);padding:22px 0 40px;color:var(--mut);font-size:14px}}
</style>
</head>
<body>
<header><div class="wrap"><a class="home" href="/"><svg viewBox="0 0 64 84" aria-hidden="true"><path fill="#ff3fb0" d="M0 20L16 4V68L0 84Z M20 0H52L64 12L48 28V16H20Z M64 17.6V44L52 56H20V40H48V33.6Z"/></svg>pulp reader</a><nav><a href="/">{t('Inicio', 'Home')}</a><a href="regalos">{t('Guía de regalos', 'Gift guide')}</a><a href="precios">{t('Precios', 'Pricing')}</a></nav>
<div class="lang"><button onclick="setLang('es')">ES</button><button onclick="setLang('en')">EN</button></div></div></header>
<main>
<div class="hero"><div class="floor"></div><div class="wrap">
<div><p class="kick"><i></i>{t('Guía gratis · estreno 18 de diciembre', 'Free guide · in theaters December 18')}</p>
<h1>{t('Qué leer antes de', 'What to read before')} <b>DOOMSDAY</b></h1>
<p class="lede">{t(f'{N} cómics de Doctor Doom para llegar listo al cine: quién los hizo, de qué se tratan, por qué los recomendamos y qué tienen que ver con la película.', f'{N} Doctor Doom comics to get you ready for the movie: who made them, what they are about, why we recommend them and how they connect to the film.')}</p>
<div class="cta">{t(f'<a class="btn" href="{PDF}" download>Descargar la guía en PDF</a><a class="btn ghost" href="{CBZ}" download>CBZ</a>', f'<a class="btn" href="{PDF_EN}" download>Download the guide (PDF)</a><a class="btn ghost" href="{CBZ_EN}" download>CBZ</a>')}</div>
<p class="tip">{t('La guía descargable está hecha como un cómic. Ábrela en <a href="https://app.pulpreader.com/">Pulp Reader</a> y activa el modo <b>Viñetas</b> para leerla cuadro por cuadro. Disponible en español y en inglés.', 'The downloadable guide is built like a comic. Open it in <a href="https://app.pulpreader.com/">Pulp Reader</a> and switch on <b>Panels</b> mode to read it frame by frame. Available in English and Spanish.')}</p>
<div class="by"><img src="img/autor/joaquin-v1.webp" alt="" width="46" height="46"><span><b>{t('Por Joaquin Barroso', 'By Joaquin Barroso')}</b>{t('Lector y coleccionista de cómics por más de 37 años', 'Comics reader and collector for more than 37 years')}</span></div></div>
<div class="fan" aria-hidden="true">{fan}</div>
</div></div>
<div class="wrap">
<p class="qh">{t('¿Poco tiempo? Lee estos tres', 'Short on time? Read these three')}</p>
<div class="quick"><a href="#books"><small>{t('Quién es', 'Who he is')}</small><b>Books of Doom</b><span class="d">{t('El origen definitivo.', 'The definitive origin.')}</span></a>
<a href="#sw"><small>{t('Hasta dónde llega', 'How far he goes')}</small><b>Secret Wars</b><span class="d">{t('Doom, Dios Emperador.', 'Doom, God Emperor.')}</span></a>
<a href="#owud"><small>{t('El Doom de hoy', 'Today\'s Doom')}</small><b>One World Under Doom</b><span class="d">{t('Emperador del mundo.', 'Emperor of the world.')}</span></a></div>
<div class="pills">{''.join(f'<a href="#{sid}">0{n + 1} · {t(*h)}</a>' for n, (sid, h, _) in enumerate(SECS))}<a href="#donde">{t('Dónde leerlos', 'Where to read them')}</a></div>
{body}
<div class="two" id="donde">
<div class="box"><h2>{t('Dónde leerlos', 'Where to read them')}</h2>
<p>{t('Los 11 de la lista oficial están en la <a href="' + APP + '" target="_blank" rel="noopener">app Marvel Comics</a> (de Marvel y WEBTOON). Con la <b>Doom Sale</b>, el plan Ultimate cuesta <b>US$3 el primer mes</b> para suscriptores nuevos, hasta el 3 de enero de 2027.', 'The 11 on the official list are in the <a href="' + APP + '" target="_blank" rel="noopener">Marvel Comics app</a> (by Marvel and WEBTOON). With the <b>Doom Sale</b>, the Ultimate plan is <b>US$3 for the first month</b> for new subscribers, until January 3, 2027.')}</p>
<p>{t('Marvel también vende sus cómics número por número en Kindle, Apple Books y GlobalComix. Secret Wars y los clásicos están en tomo; en español, busca las ediciones de Panini en tu tienda de cómics.', 'Marvel also sells single issues on Kindle, Apple Books and GlobalComix. Secret Wars and the classics are collected; in Spanish, look for the Panini editions at your comic shop.')}</p></div>
<div class="box"><h2>{t('¿Y Pulp Reader?', 'And Pulp Reader?')}</h2>
<p>{t('Marvel solo vende sus cómics digitales con DRM, así que esos se leen en sus propias apps. Pulp Reader es para todo lo que sí es tuyo en PDF, CBZ o CBR, como esta guía.', 'Marvel only sells its digital comics with DRM, so those are read in its own apps. Pulp Reader is for everything that is truly yours as PDF, CBZ or CBR, like this guide.')}</p>
<p><a class="btn" href="https://app.pulpreader.com/">{t('Abrir Pulp Reader', 'Open Pulp Reader')}</a></p><p><a href="regalos">{t('Guía de regalos sin DRM', 'DRM-free gift guide')}</a></p></div>
</div>
<div class="author"><img src="img/autor/joaquin-v1.webp" alt="Joaquin Barroso" width="88" height="88"><div><p class="al">{t('Guía hecha por', 'Guide by')}</p><p class="an">Joaquin Barroso</p><p class="ad">{t('Lector y coleccionista de cómics por más de 37 años.', 'Comics reader and collector for more than 37 years.')}</p></div></div>
<p class="fine">{t(f'Guía de fans, sin relación con Marvel, Disney ni WEBTOON. Pulp Reader no vende cómics y no gana comisión. Las portadas y los fragmentos de arte interior provienen de previews oficiales distribuidos a la prensa, se muestran solo para identificar y comentar cada obra y son © Marvel. Lista base: «Doom Before Doomsday», de Marvel y WEBTOON. Revisado el {CHECKED_ES}.', f'A fan guide, not affiliated with Marvel, Disney or WEBTOON. Pulp Reader does not sell comics and earns no commission. Covers and interior art excerpts come from official previews released to the press, are shown only to identify and comment on each work, and are © Marvel. Base list: "Doom Before Doomsday", by Marvel and WEBTOON. Checked on {CHECKED_EN}.')}</p>
</div></main>
<footer><div class="wrap">© 2026 Pulp Reader · <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a></div></footer>
</body></html>
'''
open(OUT, 'w').write(page)
print('wrote', os.path.abspath(OUT))
