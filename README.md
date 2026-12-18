# Pharmacy Inventory & Sales System

A web app that runs an independent pharmacy's stock and sales, with a pickup-ordering storefront for customers. University group project (web software engineering).

What makes it more than an online store: medicines are stocked in **batches** with expiry dates, sales take the batch that **expires first** (FEFO), customer orders **reserve** stock, every order waits for a **pharmacist's approval**, and prescriptions are **checked at pickup**.

- `PLAN.md` — the project plan
- `DESIGN.md` — the UI design system
- `docs/API.md` — every API route with its roles
- `docs/DECISIONS.md` — each design choice: what, why, and what was rejected

## Stack

| Layer | Technology |
|---|---|
| Frontend | React + Vite, React Router, Redux Toolkit, plain CSS, Recharts (owner charts only) |
| Backend | Node.js + Express, REST API over JSON |
| Database | MySQL 8, `mysql2` with raw parameterized SQL (no ORM) |
| Auth | JWT in an httpOnly cookie, bcrypt password hashes, role check on every route |

## Folders

```
database/   setup.sql, schema.sql, seed.sql
server/     Express API (src/), tests (tests/), scripts (scripts/)
client/     React app (src/)
docs/       API.md, DECISIONS.md
```

## Prerequisites

- **Node.js** LTS (20 or newer) — `node --version`
- **MySQL 8**, running — on Windows the service is usually called `MySQL80`
- **Git**

## Setup (once)

All commands start from the project folder.

### 1. Install the packages

```bash
npm install --prefix server
```

```bash
npm install --prefix client
```

### 2. Create the databases and the app user (as MySQL root)

The app never connects as root. `database/setup.sql` creates the `pharmacy` and `pharmacy_test` databases and a user `pharmacy_app` that can only use those two.

1. Open `database/setup.sql` and replace `CHANGE_ME` with a password of your choice.
2. Run it as root. MySQL asks for **your root password**; it is not stored anywhere.

```bash
mysql -u root -p -e "source database/setup.sql"
```

On Windows, if `mysql` is not recognised, use the full path (PowerShell):

```bash
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -e "source database/setup.sql"
```

You can also open the file in MySQL Workbench on a root connection and run it there.

3. Put the placeholder back so your password is not committed:

```bash
git checkout database/setup.sql
```

### 3. Create `server/.env`

Copy the example file, then edit the copy:

```bash
cp server/.env.example server/.env
```

| Variable | Value |
|---|---|
| `DB_HOST` | `localhost` |
| `DB_PORT` | `3306` |
| `DB_USER` | `pharmacy_app` |
| `DB_PASSWORD` | the password you put in `setup.sql` |
| `DB_NAME` | `pharmacy` |
| `JWT_SECRET` | any long random string (command below) |
| `PORT` | `4000` |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

`server/.env` is listed in `.gitignore`. Never commit it, and never put a password in code or docs.

### 4. Load the tables and the demo data

```bash
npm run db:reset --prefix server
```

This runs `database/schema.sql` then `database/seed.sql` as `pharmacy_app`. Run it again at any time to return to the starting demo data (**it deletes everything in the `pharmacy` database**).

The plain MySQL way also works:

```bash
mysql -u pharmacy_app -p pharmacy < database/schema.sql
```

```bash
mysql -u pharmacy_app -p pharmacy < database/seed.sql
```

#### The demo data

`database/seed.sql` is **generated**: do not edit it by hand. It holds a year of history for the owner pages (about 4,000 in-store sales, 800 online orders, 300 reviews, 124 medicines, 14 staff, 250 fictional customers) and the hand-written demo scenarios below. All its dates are relative to the day you load it, so it never goes stale. To regenerate it (for example the day before the demo, so Sundays and winter line up with the calendar):

```bash
npm run seed:generate --prefix server
```

```bash
npm run db:reset --prefix server
```

The same day always gives the same file (fixed random seed); `-- --today=2026-12-15` picks another reference day. How the stock is kept consistent is in docs/DECISIONS.md (Change 18), and `tests/seed.test.js` checks it.

## Product pictures

Every demo product has a picture in `database/product-images/`: a plain label with its name, dosage and form (we have no photos of the real boxes). `npm run images:generate` (in `server/`) writes them again; the README in that folder gives the file name rule. Pharmacists and admins upload a real photo on the product form (*Inventory > Edit*); it replaces the label at once and is stored in `server/uploads/products/`, which is not in git. A product with no picture, or whose file is missing, shows a neutral placeholder.

## Check the translations

```bash
npm run check:i18n --prefix client
```

Lists every interface sentence (and every server message shown to users) missing from the French or Arabic dictionary in `client/src/i18n/`.

## Run the tests

```bash
npm test --prefix server
```

48 tests run against the separate `pharmacy_test` database (your demo data is not touched). They cover FEFO, reservations, the order state machine, and the API's role checks, including the worked examples in `PLAN.md`:

- selling 50 from batches of 40 and 100 leaves 0 and 90;
- two orders competing for the last box: the second is refused at approval.

## Start the app

Two terminals, both from the project folder.

**Terminal 1 — API** (http://localhost:4000):

```bash
npm run dev --prefix server
```

**Terminal 2 — React app** (http://localhost:5173):

```bash
npm run dev --prefix client
```

Open **http://localhost:5173**. The React dev server forwards `/api` requests to the API, so both must be running.

## Owner area

The admin is the owner. After logging in they land on **/owner** and see two groups in the sidebar: *Owner* (Overview, Employees, Sales, Reviews, Meetings, Owner reports) and *Pharmacy* (every staff page). Each owner page has a period filter (this week, this month, last month, last 3 months, custom) and compares with the previous period of the same length. Salaries and all owner data are refused by the server to every other role (403).

- **Overview:** revenue, sales, average basket, online orders, deliveries, new customers, gross margin (from batch costs), stock value, value expiring in 30 days, forfeited deposits, average rating; revenue, category and channel charts; top and slowest products; alerts; next meetings.
- **Employees:** hire, edit and deactivate (never delete); performance per employee; a weekly shift grid. Staff see their own shifts and meetings on their dashboard.
- **Sales:** revenue and margin by time, category, product, payment method, channel and employee; busiest days and hours; every sale with the batches its boxes came from.
- **Reviews:** customers rate a completed or delivered order once; the owner replies or hides abusive reviews.
- **Meetings:** plan, edit, cancel, take notes; staff answer from their dashboard.
- **Printable reports:** sales, stock, employees, customers, deliveries, reviews; weekly or monthly; a clean A4 page printed with the browser (no header, footer or page numbers) and CSV downloads. Generated reports are kept and can be reopened.

## Demo accounts

Created by `seed.sql`. All four use the same demo password: **`Pharma2026!`** The ten other employees (for example `hela.jaziri@jasmin.example`, pharmacist) and the 250 generated customers use it too; Hatem Dridi has left, so his account cannot log in.

| Role | Email | Lands on | Can do |
|---|---|---|---|
| Admin (the owner) | `admin@jasmin.example` | Owner overview | everything, plus the owner area, users and roles |
| Pharmacist | `pharmacist@jasmin.example` | Dashboard | inventory, batches, alerts, approvals, purchase orders, reports, point of sale |
| Cashier | `cashier@jasmin.example` | Dashboard | point of sale, mark orders ready and picked up |
| Customer | `customer@jasmin.example` | Catalog | browse, cart, pickup orders, own orders |

These are fictional accounts for a local demo only. Change the passwords (Profile page) before putting the app anywhere public.

## A demo script

Run `npm run db:reset --prefix server` first so the data matches.

1. **FEFO** — log in as the cashier, open *Point of sale*, search "doliprane", add *Doliprane 500 mg*, set the quantity to 50, complete the sale. The receipt shows 40 boxes from batch DOL500-A (expires first) and 10 from DOL500-B.
2. **Alerts** — log in as the pharmacist, open *Alerts*: low stock, batches expiring within 30 days, expired batches. Write off an expired batch (a reason is required).
3. **The last box** — still the pharmacist, open *Order queue*. Orders #8 and #2 both want the single box of Zithromax. Open #8 and approve it. Open #2 and approve: refused, not enough stock to reserve.
4. **Order lifecycle** — open order #5 (*Ready for pickup* tab), mark it as picked up: stock is deducted and the reservation released. Check *Inventory* before and after. Order #5 is collected by somebody else (Youssef Mansour): the queue and the pickup dialog show the pickup person and phone, which the customer typed in the cart. For a prescription order: open #4 (Amlor, Rx, already approved), mark it ready, then try to pick it up. The button stays disabled until "Prescription checked" is ticked, and the server refuses the request without it.
5. **Customer side** — log in as the customer: the catalog opens on the category tiles with product counts. Click a tile, or search "doli" from the top bar. Then add a medicine marked *Rx* to the cart: the cart says "Bring your prescription when you collect". *My orders* shows each status, the reason of the rejected order, and a Cancel button on orders that are not collected yet.
6. **Deposit and no-shows** — as the customer, add a medicine to the cart. The summary shows the deposit rule, the 4.000 TND deposit and what is left to pay at pickup. Click *Pay deposit (demo) and place order*, then *Pay deposit (demo)*: no card details are asked. *My orders* shows "Deposit paid". Cancel the order: the deposit becomes "refunded". Order #9 was seeded as ready for 50 hours: when the API starts, its log prints "Not collected within 48 hours, closed: order #9", the order moves to the *Not collected* tab with "Deposit forfeited", and its reserved box of Vitamine C is available again. At the pickup of order #5 the dialog shows total, deposit already paid, and the amount to take now.
7. **Roles** — as the customer, type `/inventory` in the address bar: you are sent back to the catalog. In `docs/API.md` and the tests you can show that the server refuses too (403), which is the part that matters.
8. **Registration** — log out and open *Create an account*. Phone, date of birth and address are required. Try a birth date less than 18 years ago (refused), then the phone number of the demo customer, +216 20 000 004 (refused: one account per number).
9. **Waiting list** — as the customer, search "imodium" (out of stock) and click *Notify me*; *My orders* now shows it under *Waiting list* as "Waiting", next to Advil, which is already "Back in stock". As the pharmacist, *Alerts > Customers to call* lists her for Advil. Receive a batch of Imodium (*Inventory > Receive batch*): she appears in the call list for Imodium too, and her account shows "Back in stock". Click *Called*.
10. **Repeat orders** — the seed has a repeat order due today (Amlor + Glucophage every 4 weeks). When the API starts, its log prints "Repeat orders due today, created: order #…" with the new order's number; the pharmacist sees it under *Pending* marked "Repeat order", and the customer sees it in *My orders*. As the customer, open *Repeat orders*: the next date is in 4 weeks. Resume the paused one, edit it, or create a new one (you can copy the items of the cart).
11. **Delivery** — as the customer, put an over-the-counter medicine in the cart and choose *Delivery*: the 4.000 TND fee appears in the total and the address is prefilled from the profile. Add an *Rx* medicine: delivery becomes unavailable. As staff, order #11 is in the *Out for delivery* tab with its address and fee; *Mark as delivered* shows the cash to take (goods + fee − deposit) and deducts stock FEFO.
12. **Pharmacy info** — any role: open *Our pharmacy* (top bar or footer for customers, *Pharmacy info* in the staff sidebar): contact details, the OpenStreetMap map, the "Open in Google Maps" link, and the opening hours with Saturday marked on duty. As the admin, click *Edit pharmacy info*, change the Sunday hours or the note, save, and reload the page as a customer.
13. **Languages** — the demo customer's account is saved in French and the admin's in Arabic (the pharmacist and cashier use English): log in as each and the interface opens in that language (Arabic right to left). Switch with the language menu in the top bar or sidebar; log out and in again and the choice is kept. On the login page a visitor can switch too.
14. **Product pictures** — the catalog cards, product page, cart, point of sale and inventory show a photo of each box. As the pharmacist, open *Inventory > Edit* on a product, choose a new photo (the preview updates), save, and see it in the catalog. *Remove picture* brings back the placeholder.
15. **Choosing a role at login** — open */login*: four choices (Customer, Cashier, Pharmacist, Admin). Choose *Pharmacist* and log in with the cashier's email and password: refused with "This is not a pharmacist account", because the server compares the choice with the account. Log in correctly, log out: the login page now opens directly on the pharmacist form (the choice is remembered in this browser); *Change role* goes back to the four choices. A link such as `/login?role=customer` opens the customer form, the only one with *Create an account*. While running with `npm run dev`, each form shows the matching demo account; a production build does not contain it.
16. **Admin** — log in as the admin, open *Users*, create a staff account, change a role. Open *Reports*.
17. **Public home page and the two styles** — log out and open `/`: no login needed. The pharmacy's name and mark, one sentence, today's hours (Saturday also says it is on duty), then the address set large with the week's hours and the map, then the category tiles in their tints. Click *Skin care*: the customer login opens, and after logging in you land on the Skin care products. Switch to Arabic on `/` (the menu button on a phone): the page reads right to left. Compare the customer catalog (tinted tiles with icons, large photo frames, cards that lift on hover, a drawing on the empty cart) with the same catalog as the pharmacist (plain tiles, staff style, unchanged): one app, two styles, both in DESIGN.md.
18. **Owner overview** — log in as the admin: you land on */owner*. Key numbers for this month with the change against the previous month-long period (green up, red down), revenue per day (Sundays at zero: closed), revenue by category and by channel, top and slowest products, low stock and expiring batches, next meetings. Switch the period to *Last 3 months*: the revenue chart switches to weeks.
19. **Employees and shifts** — *Employees*: hire dates, status (Bilel Khemiri on leave, Hatem Dridi left) and salaries, which only the owner sees. Open Karim Trabelsi: approvals, average approval time, batches received, write-offs. *Shift schedule*: the weekly grid; add a shift, try adding the same one twice (refused). Log in as the pharmacist: the dashboard shows his shifts and meetings, where he answers *Attending*. Back as the owner, edit an employee and set the status to *Left*: that person is logged out at their next click and can no longer log in.
20. **Sales, reviews, meetings** — *Sales*: margin, payment methods, channels, employees, busiest weekdays and hours; open a sale in the table to see which batch each box came from. As the customer, *My orders* > *Rate this order* on order #1; as the owner, *Reviews* shows it: reply, or hide an abusive one (two are already hidden). *Meetings*: month, week and list views; plan a meeting with two people, add notes to a past one.
21. **Printable reports** — *Owner reports*: choose *Sales report*, *Monthly*, last month, *Generate*. The A4 page has the logo, title, period, generation date and who generated it. *Print / save as PDF*: the print preview shows only the report, with no sidebar and no browser header, footer or page numbers. *Download CSV* on any table. Back on *Owner reports*, the list shows every generated report; open one again, or switch the language to Arabic and reopen it (the same numbers, translated).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing DB_PASSWORD...` | `server/.env` does not exist or the value is empty (step 3). |
| `Cannot connect to MySQL: Access denied for user 'pharmacy_app'` | The password in `server/.env` is not the one you put in `setup.sql`. As root: `ALTER USER 'pharmacy_app'@'localhost' IDENTIFIED BY 'your-password';` |
| `Cannot connect to MySQL: connect ECONNREFUSED` | MySQL is not running. Start the `MySQL80` service. |
| The page says it cannot reach the server | The API (terminal 1) is not running. |
| `npm install` is slow or fails inside OneDrive | The project is in a synced folder. Pause OneDrive while installing, or move the project outside it. |
