# test-web-app

Small frontend-only React + Vite grocery and meal tracker used to prove the local -> GitHub -> Vercel workflow.

## Scripts

- `npm run dev` starts the local Vite dev server
- `npm run build` creates the production build
- `npm run lint` runs oxlint

## Notes

- Weekly app state is stored in `localStorage` under `test-web-app.kitchen-planner`
- You can add groceries, save reusable meal templates, log meals, and generate a stock-up list
- Starting a new week clears groceries and meal history but keeps saved templates
- Current deployment target is Vercel only
