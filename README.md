# Fiscalização de Obras

App instalável no celular (campo) e no computador (gestão) para acompanhar as obras empenhadas às empreiteiras.

- **App:** este repositório, publicado no GitHub Pages.
- **Dados:** uma planilha Google por divisão, com o Apps Script `Codigo.gs`. As fotos, plantas e PDFs ficam no Drive da mesma conta.
- **Códigos de acesso:** ficam só na aba `chaves` de cada planilha. Nunca vão para este repositório.

---

## Parte 1 · Planilha da divisão (ex.: conta fiscalizacaovcmcep@gmail.com)

1. Entre no Google Planilhas com a conta da divisão e crie uma planilha em branco chamada **Fiscalização VCMCEP · app**.
2. Abra **Extensões → Apps Script**, apague o que estiver lá, cole todo o conteúdo do `Codigo.gs` e clique em **Salvar**.
3. Volte para a planilha e recarregue a página (F5). Vai aparecer o menu **Fiscalização**.
4. Clique em **Fiscalização → 1. Configurar**.
   - O Google pede autorização: **Avançado → Acessar (não seguro)**. Isso é normal para um script próprio.
   - Informe a sigla **VCMCEP** e o prefixo **CEP**.
   - O script cria as abas, a pasta de arquivos no Drive e os dois primeiros códigos: um de gestor e um de fiscal.
5. Na aba **chaves**, inclua uma linha por empreiteira:
   - coluna **papel** = `empreiteira`;
   - coluna **empresa** = o nome exatamente como vai ser digitado no empenho (ex.: `Serpa`);
   - depois clique em **Fiscalização → 2. Gerar códigos que faltam**.
6. Clique em **Implantar → Nova implantação**, escolha o tipo **App da Web** e configure:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
7. Clique em **Implantar** e copie o endereço que termina em **/exec**.

## Parte 2 · Publicar o app no GitHub (uma conta só, para todas as divisões)

1. Crie a conta no GitHub. Conta usada: `fiscalizacaovcm`.
2. Clique em **New repository**, dê o nome `fiscalizacaovcm` e escolha **Public**. Pode ser público porque aqui só fica o código, sem nenhum dado.
3. No `config.js`, cole o endereço /exec na linha da `CEP`.
4. Clique em **Add file → Upload files**, arraste todos os arquivos desta pasta e confirme em **Commit changes**.
5. Vá em **Settings → Pages**. Em Source, escolha **Deploy from a branch**, depois **main** e **/(root)**, e clique em **Save**.
6. Em 1 ou 2 minutos o app estará em `https://fiscalizacaovcm.github.io/fiscalizacaovcm/`.

## Parte 3 · Usar

- **Gestão (computador):** abra o link, entre com o código de **gestor** e use **Empenhar obra** para subir o PDF do projeto.
- **Campo (celular):** abra o link no **Chrome** (Android) ou no **Safari** (iPhone) e entre com o código da empreiteira.
  - Android: toque em **Instalar**.
  - iPhone: toque em **Compartilhar → Adicionar à Tela de Início**.
  - Permita **localização** e **câmera** quando o celular pedir.
- **Sem sinal:** o registro fica guardado no celular e é enviado sozinho quando o sinal volta.
- **Bloquear um código:** na aba `chaves`, mude a coluna **ativa** para `NÃO`.

## Liberar por partes (módulos)

O app sobe inteiro, mas cada parte só aparece quando o gestor libera, em **Conta → Módulos liberados**:

| Módulo | O que libera | Quem usa |
| --- | --- | --- |
| Obras (sempre ligado) | empenho pela AES e pelo PDF, painel, mapa, 3D, BDO, perguntas | Copel |
| Campo | fotos, avanço poste a poste, conferência do fiscal | empreiteira e fiscal |
| PDE e PLV | pedido, aprovação e tela para copiar ao sistema | empreiteira e fiscal |
| Medição e documentos | assinaturas, BMD, TCO, encerramento | gestor e empreiteira |
| Modificação de projeto | proposta e aprovação de mudança no projeto | empreiteira e fiscal |

- Cada módulo pode ficar desligado, ligado para todas ou só para algumas empreiteiras.
- Planilha nova nasce só com **Obras**. Planilha que já tinha registros continua com tudo ligado.
- A trava também está no servidor: empreiteira sem o módulo não consegue enviar nada dele.

## Ligar ao app de Assinaturas

A AES que chega no app de Assinaturas para a empreiteira assinar entra aqui sozinha: os projetos aparecem em **Empenhar obra** esperando só o PDF. A obra mostra em **Dados** o que já foi assinado e, com a FF assinada, oferece **Encerrar a obra**.

1. Na planilha do Assinaturas (versão 1.7 em diante): menu **Assinaturas → Ligar ao app de Obras**. Ele mostra o endereço e o código.
2. Na planilha daqui: menu **Fiscalização → Ligar ao app de Assinaturas**. Cole os dois. Ele testa na hora.

O código fica só na aba `config` (`chaveAssinaturas`) e só lê: não assina, não envia e não exclui nada. Para desligar, coluna `ativa` = NÃO na aba `chaves` do Assinaturas.

## Velocidade

- Cada ida à planilha custa caro no Apps Script. O servidor guarda uma cópia das abas no cache por 10 minutos e, quando alguém salva, relê só a aba que mudou.
- O app recebe só o que mudou desde a última vez. Uma vez por dia ele recarrega tudo, por garantia.
- Editou uma célula na planilha à mão? O app percebe sozinho. **Apagou ou inseriu linhas?** Use o menu **Fiscalização → Mexi na planilha: avisar o app**.
- Obra e AES seguem para o servidor em segundo plano (`envio.js`) e ficam guardadas no aparelho até ele confirmar.
- **Conta → Velocidade do servidor** mostra quanto a pessoa esperou e quanto disso foi o servidor.

## Atualizar

> Toda versão publicada tem de trocar o número `VERSAO` no `sw.js`. O app abre com os arquivos guardados no aparelho; é esse número que faz buscar os novos.

- **App:** suba os arquivos novos no repositório e troque `VERSAO` no `sw.js` (ex.: `v2`) para os celulares baixarem a versão nova.
- **Script da planilha:** cole o código novo e use **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar**.
  - **Nunca** use "Nova implantação" de novo, porque o endereço muda e o app perde a conexão.

## Adicionar outra divisão (VCMSUL, VCMMSL, VCMCMN)

1. Na conta Gmail da divisão, repita a **Parte 1** com a sigla e o prefixo dela:
   - VCMSUL → `SUL`
   - VCMMSL → `MSL`
   - VCMCMN → `CMN`
2. Cole o endereço /exec dela no `config.js` e suba só esse arquivo no GitHub.
3. O gestor que tiver códigos de mais de uma divisão pode conectar todas em **Conta → + Conectar outra divisão** e ver a regional somada no painel.

## Observações

- Os arquivos (plantas, fotos e PDFs) ficam no Drive da divisão, compartilhados **só por link**. Quem não tem o link não encontra os arquivos.
- O app lê automaticamente os postes numerados dos PDFs do GEO. Se algum PDF vier como imagem (escaneado), os postes são marcados à mão na tela de conferência.
- As US executadas são estimadas proporcionalmente aos postes executados.

## Obras dentro do app de Assinaturas (pasta copel/)
A Copel usa Obras pelo link do Assinaturas. O servidor dele busca `copel/obras.html`, `copel/versao.json` e `copel/lib/` na branch `main` e abre num quadro da própria página.
- **Atualizar a tela:** `python3 dev/monta_copel.py <saída> <pasta com pdf.min.js e pdf.worker.min.js>`, copiar a saída para `copel/` na `main` e enviar. Vale para todos na segunda vez que abrirem, sem mexer no Apps Script. É produção: só com aprovação.
- **Entrar:** o Assinaturas dá um passe de uso único (2 minutos) e o servidor de Obras confere o passe com o código da ligação.
