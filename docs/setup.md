# Setup

You need Node.js 24 or newer and MySQL 8. Python 3.13 is only for the tools in [`python/`](../python/README.md).

## 1. Get the code

```
git clone https://github.com/arpitkgupta/paisa-trail.git
cd paisa-trail
```

## 2. Create the database user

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

## 3. Fill in the settings

Copy `.env.example` to `.env` and put the same password after `DB_PASSWORD=`. If it contains `#` or spaces, put it in
double quotes. Git ignores `.env`.

`WEBHOOK_SECRET` can be any random text of 32 characters or more. This prints one:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 4. Install and run

```
npm install
npm run migrate
npm run dev
```

`npm run migrate` creates or updates the tables. Run it again after pulling new code.

The dashboard is at http://localhost:5280 and the API at http://localhost:5281. Press the button on the first page to make a
run of 1,000 simulated payments, or send one with `node sim/src/cli.js send`.

`npm test` runs every test. It needs MySQL running.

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

If the host puts a proxy in front of the server, set `VISITOR_ADDRESS_HEADER` to the header in which that proxy always
writes the visitor's address (`X-Real-IP` on Railway). Without it everyone counts as one visitor and shares one visitor's limits.
Don't set it without such a proxy: then anyone could send the header and get around the limits.

On a small disk, start MySQL with `--disable-log-bin`. Its log of changes is kept for 30 days and would fill the disk first.
