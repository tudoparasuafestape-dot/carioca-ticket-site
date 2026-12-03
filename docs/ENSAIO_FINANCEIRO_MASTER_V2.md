# Ensaio da conferência financeira do Master

O componente novo é candidato e não está carregado no Backoffice vigente. O teste do
PR simula o transporte, sem autenticação real, sem páginas públicas e sem autorização
de exibição ou repasse.

Antes de homologar o fluxo integrado:
1. Ligar a interface a um acesso privado com identidade de Master e de produtor
   de teste. A rota deve ficar desligada por padrão e existir somente na homologação.
   Usar a permissão restrita ao arquivo já confirmada pelo editor. Não reativar
   implantação arquivada ou mudar OAuth para conseguir acesso.
2. Entrar como produtor fictício e tentar abrir o painel de conferência: negar e
   verificar que o arquivo financeiro não foi aberto. Entrar como Master fictício,
   carregar o evento de teste; nenhuma lista deve carregar antes da ação.
3. Classificar venda e compra de teste pelo identificador, mesmo com o mesmo valor.
   Classificar o terceiro pedido como expirado. Confirmar a classificação e obter
   os dois subtotais separados na prévia. Trocar de evento com consulta em andamento
   e verificar que o retorno anterior é descartado.
4. Alterar uma revisão fictícia após a prévia e exigir nova confirmação. Em nova
   prévia válida, confirmar a conferência. O titular não deve receber valores;
   “Autorizar exibição” continua um processo separado e não faz parte deste teste.
5. Revogar a sessão de teste, repetir e observar bloqueio. Remover as linhas e a
   ativação temporárias, verificar que acesso e dados ficaram fechados.
