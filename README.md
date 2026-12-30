# ReTrack

ReTrack is an inventory and sales web app for small stores. It helps store owners and staff track stock, record sales at the counter, get warned about low stock and items close to expiry, and see daily, weekly and monthly sales totals. It keeps working without internet and syncs the saved sales once the connection returns.

Sample client: Cherry's Homemade Ice Cream and Dessert.

**Live demo:** https://retrack-inventory.vercel.app

## Objectives

- Keep live stock counts for every product.
- Record sales quickly at the counter, by searching, filtering by category, or scanning barcodes.
- Warn owners about low stock and expiring items.
- Give owners accurate daily, weekly and monthly totals, with CSV export.
- Keep working offline, and sync without duplicate sales.
- Let owners set prices, while staff record sales and stock-ins with limited menus.

## Main features

- **Dashboard:** total sales, revenue, products and low-stock count, recently added products, and items near expiry.
- **Point of sale:** search, category filter, barcode scanning, cart with subtotals, payment method, and a Purchase button.
- **Add item:** name, category, supplier, cost, selling price, quantity, expiry date (optional), product photo, barcode, per-kilo or per-liter selling, and bundle prices such as 3 for ₱50.
- **Sales:** sales by date range, a line graph, and CSV export.
- **Sales report:** daily, weekly, monthly and custom ranges, with a sales-versus-profit chart and a daily breakdown.
- **Inventory log:** every stock change with date, product, change, quantity, the account that made it, and a note.
- **Notifications:** low-stock alerts that can be cleared one at a time or all at once.
- **Offline mode and sync:** sales and stock changes are saved on the device while offline, and a Sync now button uploads them when the connection returns.
- **Staff accounts:** staff can sell and stock in, but cannot change prices.

## Technologies and tools

| Part | Technology |
|---|---|
| Backend | PHP 8.2+ (Docker image uses PHP 8.4), Laravel 12, Laravel Sanctum (API tokens) |
| Database | PostgreSQL (hosted on Neon) in production; SQLite for local development and tests |
| Frontend | React 19, Vite, React Router, Bootstrap 5, Ant Design icons, Font Awesome, Chart.js |
| Frontend extras | `vite-plugin-pwa` (installable app and offline support), `barcode-detector` (barcode scanning), jsPDF and jspdf-autotable (PDF export) |
| Photo storage | Cloudinary |
| Hosting | Frontend on Vercel, backend on Render (Docker), database on Neon |
| Testing | PHPUnit (Laravel feature tests) |

## Project structure

```
ReTrack/
├── backend/        Laravel API (routes/api.php, app/, database/migrations, tests/)
├── frontend/       React + Vite app (src/components, src/pages, src/offline.js)
└── README.md
```

## Installation and setup

### Requirements

- PHP 8.2 or newer, with the `pdo_sqlite` or `pdo_pgsql` extension
- Composer
- Node.js 20 or newer, with npm

### 1. Clone the repository

```bash
git clone https://github.com/likers-risk/retrack.git
cd retrack
```

### 2. Set up the backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Open `.env` and set the database. For a quick local start, use SQLite:

```
DB_CONNECTION=sqlite
DB_DATABASE=/absolute/path/to/backend/database/database.sqlite
```

Create the SQLite file and run the migrations:

```bash
touch database/database.sqlite
php artisan migrate
```

Set `CLOUDINARY_URL` in `.env` if you want product photos stored on Cloudinary. Leave it empty to store photos on the local server.

### 3. Set up the frontend

```bash
cd ../frontend
npm install
```

Create `frontend/.env` and point it at the backend:

```
VITE_API_URL=http://127.0.0.1:8000
```

## Running the application

Start the backend and frontend in two terminals.

```bash
# Terminal 1: backend
cd backend
php artisan serve
```

```bash
# Terminal 2: frontend
cd frontend
npm run dev
```

Open the address that Vite prints (usually http://localhost:5173).

### Using the app

1. **Sign up** to create the owner account. Signing up creates the owner and its store.
2. **Add products** from the Add Item page.
3. **Sell** from the Shopping page: search or scan a product, add it to the cart, choose a payment method, and press Purchase.
4. **Check reports** from the Sales Report page, and watch the dashboard and Notifications for low stock.
5. **Add staff** from the Settings page. Staff accounts can sell and stock in, but cannot change prices.

### Running the tests

```bash
cd backend
php artisan test
```

## Deployment notes

- The frontend is deployed to Vercel and reads the backend address from `VITE_API_URL`.
- The backend is deployed to Render using `backend/Dockerfile`. Environment variables are set in the Render dashboard, not in the repository.
- Real secrets (database URL, `APP_KEY`, Cloudinary and mail keys) are kept out of the repository. Only `backend/.env.example` is committed.

## Group members and contributions

| Member | Role | Contributions |
|---|---|---|
| Princess Eyre M. Bonghanoy | Project leader | [TO BE FILLED BY THE GROUP] |
| Nick Rainier Callanta | [TO BE FILLED] | [TO BE FILLED BY THE GROUP] |
| Judith Isaga | [TO BE FILLED] | [TO BE FILLED BY THE GROUP] |
| Rusell Pernito | [TO BE FILLED] | [TO BE FILLED BY THE GROUP] |
| Yuu Coles | [TO BE FILLED] | [TO BE FILLED BY THE GROUP] |

## License

[TO BE FILLED BY THE GROUP, or remove this section]
