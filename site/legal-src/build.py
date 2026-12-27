# Builds site/precios.html, terminos.html, privacidad.html, reembolsos.html (Spanish + English, same toggle as the landing).
# Edit the texts below and run: python3 site/legal-src/build.py
import os, re, html, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plans as P
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SELLER = os.environ.get('PULP_SELLER', 'Jose Joaquín Barroso Rodriguez')  # legal name of the person or company that sells Pulp Reader
COUNTRY_ES, COUNTRY_EN = 'México', 'Mexico'
UPDATED_ES, UPDATED_EN = '16 de diciembre de 2026', 'December 16, 2026'

# pages changed after the date above
UPDATED = {'precios': ('22 de diciembre de 2026', 'December 22, 2026')}

def page(slug, t_es, t_en, body):
    upd_es, upd_en = UPDATED.get(slug, (UPDATED_ES, UPDATED_EN))
    PLANS_CSS = P.CSS if slug == 'precios' else ''
    nav = ''.join(f'<a href="{s}"><span class="es">{e}</span><span class="en">{n}</span></a>' for s, e, n in [
        ('precios', 'Precios', 'Pricing'), ('terminos', 'Términos', 'Terms'), ('privacidad', 'Privacidad', 'Privacy'), ('reembolsos', 'Reembolsos', 'Refunds')])
    return f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{t_es} · Pulp Reader</title>
<meta name="description" content="{t_es} de Pulp Reader, el lector de cómics para coleccionistas y creadores.">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com">
<meta name="theme-color" content="#0b0b0c">
<meta name="color-scheme" content="dark">
<link rel="canonical" href="https://pulpreader.com/{slug}">
<link rel="icon" href="favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<script>(function(){{var l=null;try{{l=new URLSearchParams(location.search).get('lang')}}catch(e){{}}if(l!=='es'&&l!=='en'){{try{{l=localStorage.getItem('pulp.lang')}}catch(e){{}}}}if(l!=='es'&&l!=='en')l='es';document.documentElement.lang=l;window.setLang=function(x){{try{{localStorage.setItem('pulp.lang',x)}}catch(e){{}}document.documentElement.lang=x;document.title=x==='en'?{t_en!r}+' · Pulp Reader':{t_es!r}+' · Pulp Reader'}};if(l==='en')document.title={t_en!r}+' · Pulp Reader'}})();</script>
<style>
@font-face{{font-family:"Hanken Grotesk";src:url(fonts/hanken-grotesk-latin.woff2) format("woff2");font-weight:100 900;font-display:swap}}
:root{{--bg:#0b0b0c;--card:#151517;--ink:#f4f4f2;--tx:#cfcfcb;--mut:#a3a3a0;--line:#2e2e32;--cy:#2fe3f7;--pk:#ff3fb0;--yl:#f4f4f2}}
:root[lang=es] .en,:root[lang=en] .es{{display:none!important}}
body{{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 "Hanken Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif}}
a{{color:var(--cy)}}
.wrap{{max-width:760px;margin:0 auto;padding:0 22px}}
header{{border-bottom:1px solid var(--line);padding:18px 0}}
header .wrap{{display:flex;align-items:center;gap:18px;flex-wrap:wrap}}
.home{{display:inline-flex;align-items:center;gap:9px;font:700 22px/1 "Hanken Grotesk",sans-serif;color:#fff;text-decoration:none;letter-spacing:-.03em}}.home svg{{width:23px;height:30px;flex:none}}
nav{{display:flex;gap:14px;flex-wrap:wrap;font-size:15px}}nav a{{color:var(--mut);text-decoration:none}}nav a:hover{{color:#fff}}
.lang{{margin-left:auto;display:flex;gap:4px}}.lang button{{all:unset;cursor:pointer;font:700 13px/1 inherit;padding:7px 10px;border:1px solid var(--line);border-radius:4px;color:var(--mut)}}
main{{padding:34px 0 60px}}h1{{font-size:38px;line-height:1.1;margin:0 0 6px}}h2{{font-size:22px;margin:34px 0 8px}}
.upd{{color:var(--mut);font-size:14px;margin:0 0 24px}}
{PLANS_CSS}
footer{{border-top:1px solid var(--line);padding:22px 0;color:var(--mut);font-size:14px}}
</style>
</head>
<body>
<header><div class="wrap"><a class="home" href="/"><svg viewBox="0 0 64 84" aria-hidden="true"><path fill="#ff3fb0" d="M0 20L16 4V68L0 84Z M20 0H52L64 12L48 28V16H20Z M64 17.6V44L52 56H20V40H48V33.6Z"/></svg>pulp reader</a><nav>{nav}</nav>
<div class="lang"><button onclick="setLang('es')">ES</button><button onclick="setLang('en')">EN</button></div></div></header>
<main><div class="wrap">
<h1><span class="es">{t_es}</span><span class="en">{t_en}</span></h1>
<p class="upd"><span class="es">Última actualización: {upd_es}</span><span class="en">Last updated: {upd_en}</span></p>
{body}
</div></main>
<footer><div class="wrap">© 2026 Pulp Reader · {html.escape(SELLER)} · <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a></div></footer>
</body></html>
'''

def bi(es, en, tag='p'):
    return f'<{tag}><span class="es">{es}</span><span class="en">{en}</span></{tag}>\n'
def h2(es, en): return bi(es, en, 'h2')
def ul(items):
    return '<ul>' + ''.join(f'<li><span class="es">{e}</span><span class="en">{n}</span></li>' for e, n in items) + '</ul>\n'

MOR_ES = 'Las compras de Pulp Reader las procesa nuestro revendedor en línea <a href="https://www.paddle.com">Paddle.com</a>. Paddle.com es el comerciante registrado (merchant of record) de todos nuestros pedidos: cobra, emite el recibo, calcula los impuestos que correspondan y atiende las consultas sobre pagos y devoluciones.'
MOR_EN = 'Our order process is conducted by our online reseller <a href="https://www.paddle.com">Paddle.com</a>. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns.'

# ---------- Pricing ----------
plans = P.table()
pricing = (bi('Pulp Reader es un lector de cómics: tú pones tus archivos PDF, CBZ y CBR sin DRM. No vendemos ni distribuimos cómics.',
              'Pulp Reader is a comic reader: you bring your own DRM-free PDF, CBZ and CBR files. We do not sell or distribute comics.')
    + plans
    + bi(f'Cuando termina la prueba, sigues leyendo con el Básico, Plus o Pro. Tus cómics y tu progreso no se pierden. Los planes anuales se cobran una vez al año.', 'When the trial ends, keep reading with Basic, Plus or Pro. Your comics and your progress are never lost. Yearly plans are charged once a year.')
    + bi(f'<strong>Básico</strong>: el lector completo, US${P.PRICES["basic"][0]} al mes o US${P.PRICES["basic"][1]} al año. <strong>Plus</strong>: suma una biblioteca privada en la nube de 20 GB para tus propios archivos, todos los temas y la IA básica (identificar cómics y explicar páginas y citas), US${P.PRICES["plus"][0]} al mes o US${P.PRICES["plus"][1]} al año. <strong>Pro</strong>: todo lo de Plus con 100 GB de nube y {P.CREDITS["pro"]} créditos de IA al mes (Plus trae {P.CREDITS["plus"]}) para traducir globos, escuchar con las voces Pulp y ver fichas de cada número, US${P.PRICES["pro"][0]} al mes o US${P.PRICES["pro"][1]} al año.',
         f'<strong>Basic</strong>: the full reader, US${P.PRICES["basic"][0]} a month or US${P.PRICES["basic"][1]} a year. <strong>Plus</strong>: adds a 20 GB private cloud library for your own files, every theme and the basic AI (identifying comics and explaining pages and quotes), US${P.PRICES["plus"][0]} a month or US${P.PRICES["plus"][1]} a year. <strong>Pro</strong>: everything in Plus with 100 GB of cloud and {P.CREDITS["pro"]} AI credits a month (Plus brings {P.CREDITS["plus"]}) to translate balloons, listen with the Pulp voices and see issue cards, US${P.PRICES["pro"][0]} a month or US${P.PRICES["pro"][1]} a year.')
    + bi(f'<strong>Créditos de IA</strong>: traducir los globos de una página usa {P.COST["translate"]} crédito, escuchar una página con las voces Pulp {P.COST["voice"]} y la ficha de un número {P.COST["card"]}. Los créditos del plan se renuevan cada mes y no se acumulan. <strong>Paquetes de créditos</strong> (pago único, en cualquier plan): {P.PACKS[0][0]} créditos por US${P.PACKS[0][1]} o {P.PACKS[1][0]} por US${P.PACKS[1][1]}; no vencen y se usan después de los del plan.',
         f'<strong>AI credits</strong>: translating the balloons of a page uses {P.COST["translate"]} credit, hearing a page with the Pulp voices {P.COST["voice"]} and an issue card {P.COST["card"]}. Plan credits renew every month and do not roll over. <strong>Credit packs</strong> (one-time payment, on any plan): {P.PACKS[0][0]} credits for US${P.PACKS[0][1]} or {P.PACKS[1][0]} for US${P.PACKS[1][1]}; they never expire and are used after your plan\'s.')
    + bi(f'<span class="fo"><strong>Pase de fundador: US${P.FOUNDER_YEAR} al año.</strong> Solo en el mes de lanzamiento, hasta el {P.PRESALE_END_ES} de 2027: todo lo de Plus, con ese precio congelado mientras sigas suscrito. Si cancelas después de tu primer año pagado, te quedas con el lector para siempre; solo se apagan las funciones con IA.</span><span class="fc"><strong>Pase de fundador</strong>: se vendió solo en el mes de lanzamiento. Quienes lo compraron conservan su precio y sus beneficios mientras sigan suscritos.</span>',
         f'<span class="fo"><strong>Founder pass: US${P.FOUNDER_YEAR} a year.</strong> Only in the launch month, until {P.PRESALE_END_EN}, 2027: everything in Plus, with that price locked for as long as you stay subscribed. If you cancel after your first paid year, you keep the reader forever; only the AI features switch off.</span><span class="fc"><strong>Founder pass</strong>: sold only in the launch month. Founders keep their price and benefits while they stay subscribed.</span>')
    + bi('Los precios están en dólares estadounidenses. Según tu país, al pagar se suman los impuestos que correspondan (IVA o impuesto sobre ventas). Las suscripciones se renuevan solas y las cancelas cuando quieras desde el enlace de tu recibo o escribiendo a hola@pulpreader.com.',
         'Prices are in US dollars. Depending on your country, applicable taxes (VAT or sales tax) are added at checkout. Subscriptions renew automatically and you can cancel anytime from the link in your receipt or by writing to hola@pulpreader.com.')
    + bi(MOR_ES, MOR_EN))

# ---------- Terms ----------
terms = (bi(f'Estos términos regulan el uso de Pulp Reader (la app en app.pulpreader.com, el sitio pulpreader.com y las apps que publiquemos). Pulp Reader lo ofrece {html.escape(SELLER)}, con domicilio en {COUNTRY_ES} ("nosotros"). Al usar Pulp Reader aceptas estos términos.',
            f'These terms govern your use of Pulp Reader (the app at app.pulpreader.com, the website pulpreader.com and any apps we publish). Pulp Reader is provided by {html.escape(SELLER)}, based in {COUNTRY_EN} ("we", "us"). By using Pulp Reader you agree to these terms.')
    + h2('1. Qué es Pulp Reader', '1. What Pulp Reader is')
    + bi('Un lector para tus propios archivos de cómics y libros. No vendemos, alojamos ni distribuimos cómics de terceros. Tú eres responsable de tener derecho a leer los archivos que agregas. Tus archivos se quedan en tu equipo salvo que contrates una copia en la nube (planes Plus y Pro).',
         'A reader for your own comic and book files. We do not sell, host or distribute third-party comics. You are responsible for having the right to read the files you add. Your files stay on your device unless you choose a cloud copy (Plus and Pro plans).')
    + h2('2. Tu cuenta', '2. Your account')
    + bi('Para sincronizar y usar las funciones con IA necesitas una cuenta con tu correo. Cuida el acceso a tu correo: con él entras a tu cuenta. Puedes borrar tu cuenta cuando quieras desde la app (Tu cuenta &gt; Borrar mi cuenta) o escribiéndonos. Pulp Reader es para personas de 13 años o más (16 en la Unión Europea); si eres menor de edad, usa Pulp Reader con permiso de tu madre, padre o tutor.',
         'Sync and AI features need an account with your email. Keep your email secure: it is how you sign in. You can delete your account anytime in the app (Your account &gt; Delete my account) or by writing to us. Pulp Reader is for people 13 and older (16 in the European Union); if you are a minor, use Pulp Reader with your parent or guardian\'s permission.')
    + h2('3. Compras y suscripciones', '3. Purchases and subscriptions')
    + bi(MOR_ES + ' Al comprar también aceptas los <a href="https://www.paddle.com/legal/checkout-buyer-terms">términos para compradores de Paddle</a>.',
         MOR_EN + ' When you buy, you also accept <a href="https://www.paddle.com/legal/checkout-buyer-terms">Paddle\'s buyer terms</a>.')
    + bi('Los precios vigentes están en <a href="precios">Precios</a>. Las suscripciones se cobran por adelantado en cada periodo y se renuevan solas hasta que las canceles. Puedes cancelar en cualquier momento, en dos clics, desde la app (Tu cuenta &gt; Gestionar o cancelar suscripción) o en <a href="https://paddle.net">paddle.net</a>; al cancelar conservas el acceso hasta el final del periodo pagado. Si cambiamos un precio, te avisamos por correo antes de tu siguiente renovación.',
         'Current prices are on <a href="precios">Pricing</a>. Subscriptions are charged in advance each period and renew automatically until you cancel. You can cancel anytime, in two clicks, in the app (Your account &gt; Manage or cancel subscription) or at <a href="https://paddle.net">paddle.net</a>; after cancelling you keep access until the end of the paid period. If we change a price, we email you before your next renewal.')
    + h2('4. Funciones con IA y límites', '4. AI features and limits')
    + bi('Algunas funciones (traducción de globos, fichas, identificación) usan inteligencia artificial y pueden equivocarse. Cada plan tiene límites de uso por día y por mes, que se muestran en la app. Podemos ajustar esos límites para mantener el servicio funcionando para todos.',
         'Some features (balloon translation, issue cards, identification) use artificial intelligence and can make mistakes. Each plan has daily and monthly usage limits shown in the app. We may adjust these limits to keep the service running for everyone.')
    + h2('5. Uso aceptable', '5. Acceptable use')
    + bi('No uses Pulp Reader para infringir derechos de autor, compartir archivos que no te pertenecen, atacar el servicio o revender el acceso. Podemos suspender cuentas que lo hagan.',
         'Do not use Pulp Reader to infringe copyright, share files you do not own, attack the service or resell access. We may suspend accounts that do.')
    + h2('6. Garantía y responsabilidad', '6. Warranty and liability')
    + bi('Pulp Reader se ofrece "tal cual". Hacemos lo posible para que funcione bien y para no perder tus datos, pero te recomendamos guardar tus respaldos. En la medida que permita la ley, nuestra responsabilidad se limita a lo que pagaste en los últimos 12 meses. Nada de esto limita tus derechos como consumidor.',
         'Pulp Reader is provided "as is". We work to keep it running well and your data safe, but we recommend keeping your backups. To the extent the law allows, our liability is limited to what you paid in the last 12 months. Nothing here limits your consumer rights.')
    + h2('7. Cambios y contacto', '7. Changes and contact')
    + bi(f'Si cambiamos estos términos, publicamos la nueva versión aquí y te avisamos si el cambio es importante. Aplican las leyes de {COUNTRY_ES}, sin quitarte la protección de las leyes de tu país. Dudas: <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a>.',
         f'If we change these terms we publish the new version here and tell you if the change matters. The laws of {COUNTRY_EN} apply, without removing the protection of the laws of your country. Questions: <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a>.'))

# ---------- Privacy ----------
privacy = (bi(f'Responsable de tus datos: {html.escape(SELLER)}, {COUNTRY_ES}. Contacto: <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a>. Recogemos lo mínimo para que Pulp Reader funcione y nunca vendemos tus datos.',
              f'Data controller: {html.escape(SELLER)}, {COUNTRY_EN}. Contact: <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a>. We collect the minimum needed to run Pulp Reader and we never sell your data.')
    + h2('Qué datos usamos y para qué', 'What we use and why')
    + ul([('<strong>Tu correo</strong>, para tu cuenta y para avisarte de novedades si nos lo pides.', '<strong>Your email</strong>, for your account and for news if you ask for it.'),
          ('<strong>Los datos de tu biblioteca</strong> (nombres de archivo, series, progreso, listas, calificaciones y notas), y de tus equipos (nombre, último día de uso y versión de la app), para sincronizarlos y darte soporte. Los archivos de tus cómics no se suben, salvo que contrates la copia en la nube de los planes Plus o Pro.', '<strong>Your library data</strong> (file names, series, progress, lists, ratings and notes), and your devices (name, last day used and app version), to sync them and give you support. Your comic files are not uploaded unless you choose the Plus or Pro cloud copy.'),
          ('<strong>Las páginas que mandas a la IA</strong> cuando usas traducción, fichas o identificación. Se envían para procesarse y no las guardamos después.', '<strong>Pages you send to the AI</strong> when you use translation, issue cards or identification. They are sent for processing and we do not keep them afterwards.'),
          ('<strong>Tus compras</strong>: Paddle procesa el pago y nos dice qué plan tienes, tu correo y el país para impuestos. Nunca vemos tu tarjeta.', '<strong>Your purchases</strong>: Paddle processes the payment and tells us your plan, email and country for tax. We never see your card.'),
          ('<strong>Un contador de uso diario</strong> de las funciones con IA, para aplicar los límites de cada plan.', '<strong>A daily usage counter</strong> for AI features, to apply each plan\'s limits.'),
          ('<strong>Estadísticas anónimas de uso de la app</strong>: un número al azar creado en tu equipo (no ligado a tu cuenta ni a tu correo), cuándo la abres, cuántos cómics agregas y abres, en qué punto va tu prueba y si pagas, tu idioma, el tipo de equipo y el país. Nunca los nombres de tus cómics o archivos ni tu IP. Sirven para saber cuánta gente usa Pulp Reader y mejorarlo; las borramos a los 24 meses. Para desactivarlas en un equipo, abre la app con <code>?nostats=1</code> al final de la dirección.', '<strong>Anonymous app usage statistics</strong>: a random number made on your device (not linked to your account or email), when you open the app, how many comics you add and open, where your trial stands and whether you pay, your language, device type and country. Never the names of your comics or files, nor your IP. They tell us how many people use Pulp Reader so we can improve it; we delete them after 24 months. To turn them off on a device, open the app with <code>?nostats=1</code> at the end of the address.'),
          ('<strong>Tus opiniones</strong>, si nos las mandas desde la app ("Danos tu opinión" o las preguntas breves al terminar tu primer cómic o tu prueba): la carita que eliges, lo que escribes y, si lo dejas, tu correo para responderte; junto con los mismos datos anónimos de arriba (plan, idioma, tipo de equipo, país). Nunca tus cómics. Sirven para mejorar Pulp Reader; si quieres que borremos una opinión, escríbenos.', '<strong>Your feedback</strong>, if you send it from the app ("Send feedback" or the short questions after your first comic or your trial): the face you pick, what you write and, if you leave it, your email so we can reply; along with the same anonymous data above (plan, language, device type, country). Never your comics. It helps us improve Pulp Reader; write to us if you want any of it deleted.')])
    + h2('Quién nos ayuda', 'Who helps us')
    + ul([('Supabase (cuentas y sincronización), Cloudflare (sitio y servidor), Anthropic (IA), Paddle (pagos) y nuestro proveedor de correo para la newsletter. Solo usan tus datos para darnos ese servicio.', 'Supabase (accounts and sync), Cloudflare (website and server), Anthropic (AI), Paddle (payments) and our email provider for the newsletter. They only use your data to provide that service to us.')])
    + h2('Cookies', 'Cookies')
    + bi('El sitio y la app no usan cookies ni rastreadores publicitarios. Para contar visitas usamos Cloudflare Web Analytics, que no usa cookies ni te sigue entre sitios. La app guarda tu biblioteca y tus preferencias en tu propio navegador (almacenamiento local), no para seguirte.',
         'The website and the app use no cookies or advertising trackers. To count visits we use Cloudflare Web Analytics, which uses no cookies and does not follow you across sites. The app keeps your library and settings in your own browser (local storage), not to track you.')
    + h2('Menores de edad', 'Children')
    + bi('Pulp Reader no está dirigido a menores de 13 años (16 en la Unión Europea) y no recogemos a sabiendas datos de ellos. Si crees que un menor nos dio sus datos, escríbenos y los borramos.',
         'Pulp Reader is not directed to children under 13 (16 in the European Union) and we do not knowingly collect their data. If you think a child gave us their data, write to us and we delete it.')
    + h2('Tus derechos', 'Your rights')
    + bi('Puedes borrar tu cuenta y tus datos tú mismo en la app (Tu cuenta &gt; Borrar mi cuenta). También puedes pedir ver, corregir, llevarte o borrar tus datos, o darte de baja de la newsletter con un clic. Escríbenos a hola@pulpreader.com y respondemos en menos de 30 días. Esto aplica bajo la Ley Federal de Protección de Datos Personales en México, el RGPD en Europa y las leyes de tu país.',
         'You can delete your account and your data yourself in the app (Your account &gt; Delete my account). You can also ask to see, correct, export or delete your data, or unsubscribe from the newsletter with one click. Write to hola@pulpreader.com and we answer within 30 days. This applies under Mexico\'s federal data protection law, the GDPR in Europe and the laws of your country.')
    + h2('Cuánto tiempo los guardamos', 'How long we keep it')
    + bi('Mientras tengas cuenta. Si la borras, eliminamos tus datos en 30 días, salvo los registros de compra que la ley obliga a conservar.',
         'While you have an account. If you delete it, we erase your data within 30 days, except purchase records the law requires us to keep.'))

# ---------- Refunds ----------
refunds = (bi('Si Pulp Reader no es para ti, te devolvemos tu dinero.', 'If Pulp Reader is not for you, we refund you.')
    + ul([('<strong>14 días</strong> desde tu compra o desde cada renovación para pedir el reembolso completo, sin preguntas.', '<strong>14 days</strong> from your purchase or from each renewal to ask for a full refund, no questions asked.'),
          ('Pídelo respondiendo a tu recibo de Paddle, en <a href="https://paddle.net">paddle.net</a> o escribiendo a <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a> con el correo de tu compra.', 'Ask by replying to your Paddle receipt, at <a href="https://paddle.net">paddle.net</a> or by writing to <a href="mailto:hola@pulpreader.com">hola@pulpreader.com</a> with your purchase email.'),
          ('El reembolso vuelve a tu método de pago original; según tu banco tarda de 5 a 10 días hábiles.', 'The refund goes back to your original payment method; depending on your bank it takes 5 to 10 business days.'),
          ('Al reembolsar, el plan pagado se desactiva en tu cuenta. Tus cómics y tu biblioteca se quedan contigo.', 'Once refunded, the paid plan is switched off in your account. Your comics and library stay with you.'),
          ('Después de 14 días puedes cancelar la suscripción cuando quieras (en la app: Tu cuenta &gt; Gestionar o cancelar suscripción) y no se vuelve a cobrar; conservas el acceso hasta el final del periodo pagado.', 'After 14 days you can cancel your subscription anytime (in the app: Your account &gt; Manage or cancel subscription) and you will not be charged again; you keep access until the end of the paid period.')])
    + bi(MOR_ES, MOR_EN))

for slug, es, en, body in [('precios', 'Precios', 'Pricing', pricing), ('terminos', 'Términos de servicio', 'Terms of service', terms),
                           ('privacidad', 'Aviso de privacidad', 'Privacy policy', privacy), ('reembolsos', 'Política de reembolsos', 'Refund policy', refunds)]:
    open(os.path.join(OUT, slug + '.html'), 'w').write(page(slug, es, en, body))

# Landing: same table between the plans markers in site/index.html, plus the Basic price in the FAQ
idx = os.path.join(OUT, 'index.html'); L = open(idx).read()
L = re.sub(r'<!--plans:start-->.*?<!--plans:end-->', lambda m: '<!--plans:start-->' + P.table() + '<!--plans:end-->', L, flags=re.S)
L = re.sub(r'<!--plancss:start-->.*?<!--plancss:end-->', lambda m: '<!--plancss:start--><style>' + P.CSS.strip() + '</style><!--plancss:end-->', L, flags=re.S)
L = re.sub(r'<!--basicprice-es-->.*?<!--/-->', lambda m: f'<!--basicprice-es-->US${P.BASIC_MONTH} al mes o US${P.BASIC_YEAR} al año<!--/-->', L, flags=re.S)
L = re.sub(r'<!--basicprice-en-->.*?<!--/-->', lambda m: f'<!--basicprice-en-->US${P.BASIC_MONTH} a month or US${P.BASIC_YEAR} a year<!--/-->', L, flags=re.S)
open(idx, 'w').write(L)
print('ok')
