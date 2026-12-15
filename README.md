# Diárias Log

Aplicação web **mobile-first** (com suporte a **PWA**) para controle de diárias, presenteísmo semanal e comissões de caminhões — desenvolvida com auxílio de **IA**.

App desenvolvido para ajudar minha equipe no controle de comissão no meu trabalho atual.

## Principais Recursos

- **Modo Expediente (1 toque):** lançamento rápido de caminhões com botões personalizáveis (ou cálculo automático pela quantidade de caixas) e destaque da comissão do dia.
- **Turno Noturno:** suporte a expedientes que cruzam a meia-noite (ex.: `22:00` às `06:00`) sem dividir o mesmo turno em dois dias.
- **Presenteísmo Semanal & Folgas:** bônus configurável com perda automática em caso de falta e opção de desativar dias (feriado/folga) sem perder o benefício da semana.
- **Ciclo de Folha & Histórico:** resumo por dia, semana e período (ciclo configurável ou mês civil), além de calendário para edição retroativa.
- **Login com Google (opcional):** sincronização por usuário no MongoDB Atlas (basta informar `GOOGLE_CLIENT_ID` no `.env`).

## Tecnologias

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js, Express, Mongoose (MongoDB Atlas)

## Como Rodar

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Copie `.env.example` para `.env` e configure `MONGODB_URI`, `SESSION_SECRET` e (opcionalmente) `GOOGLE_CLIENT_ID`:
   ```bash
   cp .env.example .env
   ```
3. Inicie em desenvolvimento ou produção:
   ```bash
   # Desenvolvimento (frontend + API)
   npm run dev

   # Produção
   npm run build
   npm start
   ```
