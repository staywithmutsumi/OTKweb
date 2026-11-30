# Product voting

The public GitHub Pages branch is `gh-pages`. This feature branch prepares anonymous per-product `want` / `restock` voting.

1. Apply `001_product_votes.sql` to the selected Supabase project using an authorized database connection.
2. Configure `poll-config.js` with the project URL and a browser-safe publishable/anon key. Never put a secret or service-role key in this repository.
3. Run `node tools/enable-product-voting.mjs` from the repository root. This patches the inspected `index.html` without replacing its product assets or existing styling.
4. Verify the live RPC methods before publishing this branch to `gh-pages`.

The private tables have RLS enabled and no grants to anonymous clients. Only three deliberately exposed RPC methods can create a random voting session, return aggregate counts, and cast a unique `(product, browser)` vote. Session tokens are stored locally; only their SHA-256 hashes are stored in the database. Clearing browser storage or using another browser creates another voting identity. This is a lightweight anonymous preference poll.

The UI has been checked locally against a mocked RPC endpoint for voting, reload persistence, another client sharing the counts, sorting, CSV export, offline states, and 390/320 px layouts. Production database migration and RPC checks are pending connection of Supabase. No unconnected UI has been published to the live site.
