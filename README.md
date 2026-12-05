# Library Management System

A light-themed full-stack library management app built with React + Vite, Express, Supabase PostgreSQL and Supabase Auth.

## Features
- Student self-registration and login using Supabase Auth
- Admin/librarian login (create the admin user manually; instructions below)
- Role-based dashboards and API access
- Book catalog: add, edit, delete, search and availability
- Student directory (admin)
- Issue and return books with due dates
- Borrowing history and overdue tracking
- Responsive white, sage-green and beige interface

## 1. Supabase setup
1. Create a Supabase project.
2. Open **SQL Editor**, paste and run `supabase/schema.sql`.
3. In **Authentication → URL Configuration**, set your local site URL to `http://localhost:5173`.
4. In **Authentication → Providers → Email**, enable Email provider. For easier local testing, you may disable email confirmation; for real deployment, keep confirmation enabled and configure SMTP.

## 2. Create an admin account
1. In Supabase **Authentication → Users**, choose **Add user** and create an account with email/password.
2. Copy that user's UUID.
3. In SQL Editor, run:
   ```sql
   insert into public.profiles (id, full_name, role)
   values ('PASTE-ADMIN-USER-UUID', 'Library Admin', 'admin')
   on conflict (id) do update set role = 'admin';
   ```
Students who sign up through the app are automatically assigned the `student` role. They cannot choose or change their role.

## 3. Configure environment variables
Copy `backend/.env.example` to `backend/.env` and fill:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (backend only; never put this in frontend or commit it)
- `PORT=5000`
- `FRONTEND_ORIGIN=http://localhost:5173`

Copy `frontend/.env.example` to `frontend/.env` and fill:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (publishable/anon key only)

## 4. Run locally
Open two terminals:

### Backend
```bash
cd backend
npm install
npm run dev
```
API health check: `http://localhost:5000/api/health`

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

## 5. Deployment
- Backend: deploy the `backend` folder to Render. Add the backend environment variables. Set `FRONTEND_ORIGIN` to your deployed frontend URL.
- Frontend: deploy the `frontend` folder to Netlify (recommended) or GitHub Pages. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the hosting dashboard.
- GitHub Pages is static hosting; use Vite's `base` setting if deploying under a repository subpath. Netlify is simpler for this project.

## Security notes
- Never expose the Supabase service-role key in frontend code.
- All data endpoints require a valid Supabase Bearer access token.
- Admin-only endpoints check the user's database role on the server.
- Configure Supabase Auth email confirmation and production SMTP before public launch.
