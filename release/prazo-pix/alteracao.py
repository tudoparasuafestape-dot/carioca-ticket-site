"""Align only the original public Pix transport budget with the proven v2 budget."""
OLD="""        method==='ctCuponsPublicoValidarSeguroPROD'?22000:45000)"""
NEW="""        method==='ctCuponsPublicoValidarSeguroPROD'?22000:
        method==='ctCheckoutPixPublicoIniciarPROD'&&Array.isArray(args)&&args[0]&&args[0].formaPagamento==='PIX'?120000:45000)"""

def change(path, source):
    if path != 'checkout/index.html' or source.count(OLD)!=1:
        raise ValueError('Unexpected checkout baseline')
    return source.replace(OLD,NEW)
