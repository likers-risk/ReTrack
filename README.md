# ReTrack

ReTrack is an inventory and sales web app for small stores. Owners and staff use it to track stock, record sales at the counter, get warned about low stock and items close to expiry, and see daily, weekly and monthly sales totals. It keeps working without internet and syncs saved sales once the connection returns.

Sample client: Cherry's Homemade Ice Cream and Dessert.

**Live demo:** https://retrack-inventory.vercel.app

## Objectives

- Keep live stock counts for every product.
- Record sales quickly at the counter, by searching, filtering by category, or scanning barcodes.
- Warn owners about low stock and expiring items.
- Give owners accurate daily, weekly and monthly totals, with CSV export.
- Keep working offline, and sync without creating duplicate sales.
- Let owners set prices, while staff record sales and stock-ins with limited menus.

## Main features

- **Dashboard:** total sales, revenue, product count, low-stock count, recently added products, and items near expiry.
- **Point of sale:** search, category filter, barcode scanning, a cart with subtotals, a payment method choice, and a Purchase button.
- **Add item:** name, category, supplier, cost, selling price, quantity, optional expiry date, product photo, barcode, per-kilo or per-liter selling, and bundle prices such as 3 for ₱50.
- **Sales:** sales by date, a line graph, and CSV export.
- **Sales report:** today, last 7 or 30 days, last 3 or 12 months, or custom dates, with a sales-versus-profit chart and a daily breakdown.
- **Inventory log:** every stock change, with date and time, product, change, quantity, the account that made it, and a note.
- **Notifications:** low-stock alerts that can be cleared one at a time or all at once.
- **Offline mode and sync:** sales and stock changes are saved on the device while offline, and Sync now uploads them when the connection returns.
- **Accounts:** an owner (admin) signs up and creates the store. Staff accounts can sell and stock in, but cannot change prices.

## Technologies and tools

| Part | Technology |
|---|---|
| Backend | PHP 8.2 or newer (the Docker image uses PHP 8.4), Laravel 12, Laravel Sanctum for API tokens |
| Database | PostgreSQL on Neon in production; SQLite by default for local development and tests |
| Frontend | React 19, Vite, React Router, Bootstrap 5, Ant Design icons, Font Awesome, Chart.js |
| Frontend extras | vite-plugin-pwa (installable app and offline support), barcode-detector (barcode scanning), jsPDF with jspdf-autotable (PDF export) |
| Photo storage | Cloudinary when `CLOUDINARY_URL` is set; otherwise photos are saved on the local server |
| Hosting | Frontend on Vercel, backend on Render (Docker, using `backend/Dockerfile`), database on Neon |
| Testing | PHPUnit (Laravel feature tests) |

## Project structure

```
ReTrack/
├── backend/        Laravel API: routes/api.php, app/, database/migrations/, tests/
├── frontend/       React + Vite app: src/components/, src/pages/, src/offline.js
└── README.md
```

## Installation and setup

### What you need

- PHP 8.2 or newer, with the `pdo_sqlite` extension (or `pdo_pgsql` for PostgreSQL)
- Composer
- Node.js 20 or newer, with npm

### 1. Clone the repository

```bash
git clone https://github.com/likers-risk/ReTrack.git
cd ReTrack
```

### 2. Set up the backend

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

For a quick local start, keep SQLite. Create the database file and run the migrations:

```bash
touch database/database.sqlite
php artisan migrate
```

Make sure `.env` has `DB_CONNECTION=sqlite`. Set `CLOUDINARY_URL` only if you want photos stored on Cloudinary. Leave it empty to save photos on your computer.

### 3. Set up the frontend

```bash
cd ../frontend
npm install
```

Create a file named `.env` in the `frontend` folder and point it at the backend:

```
VITE_API_URL=http://127.0.0.1:8000
```

## Running the application

Open two terminals.

Terminal 1, the backend:

```bash
cd backend
php artisan serve
```

Terminal 2, the frontend:

```bash
cd frontend
npm run dev
```

Open the address Vite prints, usually http://localhost:5173.

### Using the app

1. **Sign up** to create the owner account and the store.
2. **Add products** on the Add Item page.
3. **Sell** on the Shopping page: search or scan a product, add it to the cart, choose a payment method, and press Purchase.
4. **Check reports** on the Sales Report page, and watch the dashboard and Notifications for low stock.
5. **Create staff accounts** from the owner account. Staff can sell and stock in, but cannot change prices.

### Running the tests

```bash
cd backend
php artisan test
```

## Deployment notes

- The frontend is deployed to Vercel and reads the backend address from `VITE_API_URL`.
- The backend is deployed to Render with `backend/Dockerfile`. Environment variables are set in the Render dashboard.
- Real secrets (database URL, `APP_KEY`, Cloudinary and mail keys) are not in the repository. Only `backend/.env.example` is committed.

## Group members and contributions

| Member | Role | Contributions |
|---|---|---|
| Princess Eyre M. Bonghanoy | Project leader | Lead Interviewer |
| Nick Rainier Callanta | System Analyst | Documentation Lead |
| Judith Isaga | Developer | Tester |
| Rusell Pernito | Lead Developer | Assist Documentation |
| Yuu Coles | UI/UX Designer | Assist Documentation |
