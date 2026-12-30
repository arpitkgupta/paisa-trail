# Setup

You need Node.js 24 or newer and MySQL 8.

## 1. Create the database user

Open MySQL as an administrator:

```
mysql -u root -p
```

Then run these lines, with a password of your own in place of `CHOOSE_A_PASSWORD`:

```sql
CREATE USER 'paisa_trail'@'localhost' IDENTIFIED BY 'CHOOSE_A_PASSWORD';
GRANT ALL PRIVILEGES ON `paisa\_trail%`.* TO 'paisa_trail'@'localhost';
CREATE DATABASE paisa_trail CHARACTER SET utf8mb4;
```

This user can only reach databases whose names start with `paisa_trail`. The tests use one of their own, `paisa_trail_test`, and
empty it on every run.

## 2. Fill in the settings

Copy `.env.example` to `.env` and put the same password after `DB_PASSWORD=`. If it contains `#` or spaces, put it in
double quotes. Git ignores `.env`.

`WEBHOOK_SECRET` can be any random text of 32 characters or more. This prints one:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 3. Install and run

```
npm install
npm run migrate
npm run dev
```

`npm run migrate` creates or updates the tables. Run it again after pulling new code.

The dashboard is at http://localhost:5280 and the API at http://localhost:5281.

## Putting it online

One Node.js process can do everything: it answers the API, runs the workers and serves the built dashboard. The live copy
runs on Railway with these settings:

| Setting | Value |
|---|---|
| Build | `npm run build` |
| Before each start of a new version | `npm run migrate` |
| Start | `node server/src/index.js` |
| Health check | `/api/health`, which also asks the database |

It needs every setting in `.env.example`, set on the host, and a MySQL 8 that isn't open to the internet. If MySQL runs on
another computer, also set `DB_SERVER_PUBLIC_KEY` to the text of `public_key.pem` from MySQL's data folder. Without it the
server refuses to log in, because someone in between could pretend to be the database and learn the password.
