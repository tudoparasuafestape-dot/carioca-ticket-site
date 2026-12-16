from pathlib import Path

html = Path("checkout-v2/index.html").read_text(encoding="utf-8")

assert "function isOfficialFree()" in html
assert "if(raw===null||typeof raw==='undefined'||String(raw).trim()==='')return false" in html
assert "Number.isFinite(valor)&&Math.abs(valor)<0.0001" in html
assert "Emitir ingresso gratuito" in html
assert "Nenhuma cobrança será criada" in html
assert "gratuito?'PIX':state.paymentMethod" in html
assert "cupomCodigo:gratuito?''" in html
assert "CT_CHECKOUT_DESCONTO_NAO_PODE_ZERAR_INGRESSO_PAGO" in html
assert "CT_CHECKOUT_GRATUITO_SOMENTE_PRECO_OFICIAL_ZERO" in html
assert "Nenhuma cobrança foi criada" in html

assert "Number(state.lot.precoNumero||0)===0" not in html, "Preço ausente não pode ser presumido como gratuito"

# P0 2026-10-03 — emissão gratuita finaliza venda/ingresso na mesma RPC.
# Emissão e criação de pagamento preservam o limite original de 120s.
# Consultas idempotentes de leitura têm limites menores explícitos.
assert """},method==='ctPoliticaComercialPreviewPublicoPROD'?22000:
        method==='ctCheckoutPublicoCarregarEventoPROD'?32000:
        method==='ctCuponsPublicoValidarSeguroPROD'?22000:(method==='ctCheckoutPixPublicoIniciarPROD'?120000:45000))""" in html, "A janela curta não vale para inicialização, recuperação ou Pix; confira também os três prazos de leitura"
assert "&&isOfficialFree()?120000:45000" not in html, "Bridge RPC não pode depender de função do escopo interno do checkout"

# P0 2026-10-04 — cada convite privado precisa de uma intenção idempotente própria.
# Reusar a chave do evento/forma de pagamento faz o backend tratar um novo convidado
# como retry de um pedido anterior e rejeitar antes de criar o novo pedido.
assert "function privateInviteIdempotencyScope()" in html
assert "payload&&payload.i" in html, "Escopo privado deve usar o ID estável do convite assinado"
assert "'_INV_'+convite" in html
assert "state.paymentMethod+\n          privateInviteIdempotencyScope()" in html
assert "localStorage.setItem(idempotencyStorageKey(),nova)" in html
