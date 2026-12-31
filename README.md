# Feastora — Server

Feastora A modern catering service management platform that connects customers with catering businesses. Customers can explore catering packages, review menus, request bookings, and pay after the catering service is completed. Catering managers can manage packages and bookings, while administrators oversee platform activities. Project Overview Feastora brings catering discovery and event booking into one platform. It provides role-based dashboards for three user types:

Customer: Browse packages, submit booking requests, track event progress, and make payments after service completion.

Catering Manager: Create and manage catering packages, review booking requests, update event progress, and monitor payments.

Admin: Manage users, catering managers, packages, categories, bookings, and transactions.

GitHub: https://github.com/prokash4433/feastora-server

Live Website: https://feastora-server-xi.vercel.app

Key Features Public Website

Responsive home page with featured catering packages.
Browse all available catering packages.
Search packages by name.
Filter by catering category and price range.
Sort packages by price.
View package details, menu items, pricing, and catering manager information.
About Us and Contact pages.
Authentication & Authorization

Email and password registration and login.
Google authentication.
Role-based access control for Admin, Catering Manager, and Customer.
Protected frontend routes and backend APIs.
Secure session handling and logout.
New registrations receive the Customer role by default.
Customer Dashboard

View booking statistics and recent bookings.
Submit catering booking requests with event details.
View booking details and track event progress.
Cancel pending booking requests.
View payment history.
Update profile information.
Catering Manager Dashboard

Create, view, update, and delete catering packages.
Add and manage menu items inside each package.
Accept or reject booking requests.
Update event progress: Confirmed, Preparation, In Progress, and Completed.
View payment records and revenue information.
Manage business and profile information.
Admin Dashboard

View platform statistics.
Manage customers and catering managers.
Manage catering packages and categories.
View and filter all bookings.
Monitor transactions and platform revenue.
Payment System

Pay-after-service-completion workflow.
Customers can pay only after a booking is marked Completed.
Booking totals are calculated on the backend using the package price per person and guest count.
Backend payment verification and transaction records.
Protection against duplicate payments.
AI Catering Assistant

Helps customers explore suitable packages using event type, guest count, budget, and food preferences.
Explains package contents and pricing.
Answers common booking and payment questions.
Package recommendations should use actual platform data.
Technology Stack Update this list to match the packages and services actually used in this repository. Frontend

Next.js (App Router)
TypeScript
Tailwind CSS
Shadcn/UI or the UI library used in the project
Framer Motion / Motion
Backend

Node.js
Express.js
TypeScript
MongoDB
Authentication, Payments & AI

Better Auth
MongoDB Adapter
JWT
SSLCommerz or Stripe
Gemini API or another supported AI provider
Project Structure The repository may be organized into separate client and server applications. Example: feastora/ ├── client/ # Next.js frontend ├── server/ # Express API └── README.md Adjust the structure above if your actual repository uses different folder names. Getting Started Prerequisites

Node.js (LTS recommended)
npm
MongoDB database
API credentials for the services enabled in your project
Clone the Repository git clone <YOUR_GITHUB_REPOSITORY_URL> cd feastora
Install Dependencies Install dependencies in each application directory: cd client npm install
cd ../server npm install 3. Configure Environment Variables Create the required .env files in the client and server directories. Do not commit real secrets or credentials.

Example frontend variables (use only the names required by your implementation): NEXT_PUBLIC_API_URL=http://localhost:5000 Example backend variables: PORT=5000 MONGODB_URI=your_mongodb_connection_string BETTER_AUTH_SECRET=your_auth_secret BETTER_AUTH_URL=http://localhost:3000 CLIENT_URL=http://localhost:3000 GEMINI_API_KEY=your_gemini_api_key Add payment-provider credentials only if payment integration is enabled. Variable names can differ depending on your implementation. Keep secret keys on the server and configure production values in your hosting provider's environment settings. 4. Run the Applications Run the frontend: cd client npm run dev Run the backend in a separate terminal: cd server npm run dev Use the scripts defined in each application's package.json if they differ from these examples. Booking & Payment Workflow

A customer selects a catering package and submits event information.
The backend reads the package price from the database and calculates the total.
The catering manager accepts or rejects the booking request.
For an accepted request, the manager updates the event progress.
The manager marks the service as Completed after the event.
The customer can then pay the full booking amount through the payment gateway.
The backend verifies the payment before updating the payment status to Paid.
Security

Validate input on both frontend and backend.
Enforce authentication and role permissions on protected APIs.
Do not trust prices or totals sent by the frontend.
Verify payment responses on the backend.
Keep database credentials, authentication secrets, and API keys in environment variables.
Restrict users to resources they are authorized to access.
Deployment Deploy the frontend and backend using your chosen hosting providers. Before submitting or sharing the live site, verify:

Production environment variables are configured.
CORS allows only the required frontend origin(s).
API endpoints work in production.
Direct route access and page refreshes work correctly.
Authentication and role-based authorization work after refresh.
Payment verification works in the deployed environment.
No secret credentials are exposed in the client bundle or GitHub repository.
Future Improvements

PDF quotation or booking summary generation.
Email notifications for booking and payment updates.
Customer wishlist for catering packages.
Event calendar for catering managers.
Author Your Name

GitHub: https://github.com/prokash4433/feastora-server

Live Website: https://feastora-server-xi.vercel.app
