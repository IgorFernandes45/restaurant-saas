# Print Connector (SaaS online)

Este conector roda no PC do restaurante e envia pedidos para impressoras termicas da rede local.
O sistema principal continua 100% online.

## Como parear

1. No painel do restaurante: `Admin > Impressoras`.
2. Clique em **Gerar codigo de pareamento**.
3. No `config.json` do conector, informe:
  - `apiUrl`
  - `restaurantSlug`
  - `pairingCode`
4. Rode `start-agent.cmd`.

No primeiro inicio, o conector troca o codigo por token automaticamente.

## Arquivos do conector

- `agent.mjs`
- `start-agent.cmd`
- `config.example.json`

## Requisitos

- Windows
- Node.js 18+
- PC na mesma rede das impressoras

