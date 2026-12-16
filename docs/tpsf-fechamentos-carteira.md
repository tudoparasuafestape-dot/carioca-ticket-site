# Carteira TPSF: fechamento oficial de ingressos
O Portal solicita cada evento do recorte pela mesma operação de leitura e autorização por evento já usada no Portal. A consulta roda ao abrir a carteira, ao mudar o recorte e ao voltar à aba; também pode ser atualizada no botão. A seleção do painel não é alterada. As datas e o status são do cadastro do evento. Resultado sem fechamento, consulta negada/indisponível e fechamento sem os dois totais são estados distintos. Nenhum deles contribui para o total.

## Contrato necessário para exibição
A operação `ctResumoVendasEventoPortalV2PROD` continua exigindo a autorização do servidor. A carteira só exibe números se a resposta bem-sucedida identificar exatamente o produtor e evento solicitados, tiver `vendas: 'CONFERIDAS'` e `detalhamento: 'TOTAL_APROVADO'`, além de `fechamentoIngressos` com:
- `origem: 'FECHAMENTO_OFICIAL'`;
- `ato`: identificador do ato formal de fechamento;
- `revisao`: revisão oficial no formato `CONFERENCIA-<sha256>`;
- `confirmados` e `cancelados`: contagens de ingressos expressas no mesmo ato, inteiros não negativos.

O contrato adicional ainda não é fornecido pela rota em produção para a TPSF. O índice oficial verificado não contém atos das três Rodas de Samba da carteira. Não converter pedidos, tentativas, expirados ou números dos painéis correntes em fechamento. Não alterar o índice, as permissões, janelas de exibição ou fluxo financeiro para validar a carteira.

## Verificação
`node tests/ct-tpsf-fechamentos.cjs` usa Playwright com dados fictícios isolados. Cobre o recorte publicado, total parcial, zero oficial, ausência/incompletude fora da soma, seleção intacta e limpeza por troca de contexto. Não comprova totais reais. Para concluir em produção, validar dois atos oficiais liberados de eventos TPSF e conciliar as duas contagens e revisões dos atos, por evento e no total do mesmo recorte.
