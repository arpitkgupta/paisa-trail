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
