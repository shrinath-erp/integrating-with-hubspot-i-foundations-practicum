# Integrating With HubSpot I: Foundations Practicum

A Node.js, Express, Axios, and Pug web application built for the HubSpot Academy **Integrating With HubSpot I: Foundations** certification practicum. It connects to HubSpot's CRM v3 API to display records for the **Courses** custom object in an HTML table and create (or edit) records through a form.

To review the official practicum directions, see the [HubSpot Academy practicum instructions](https://app.hubspot.com/academy/l/tracks/1092124/1093824/5493?language=en).

## HubSpot Developer Test Account & Custom Object Link

- **Developer Test Account ID:** `248029475`
- **Courses Custom Object Type ID:** `2-272639603`
- **Custom Object List View URL:** [https://app.hubspot.com/contacts/248029475/objects/2-272639603/views/all/list](https://app.hubspot.com/contacts/248029475/objects/2-272639603/views/all/list)
- **URL Structure Reference:** `https://app.hubspot.com/contacts/TEST_ACCOUNT_ID/objects/CUSTOM_OBJECT_ID/views/all/list` *(Note: NA2 portals may redirect to `app-na2.hubspot.com`.)*

## Technologies Used

- **Node.js** — JavaScript runtime
- **Express** — HTTP server and routing
- **Axios** — HubSpot REST API client
- **Pug** — Server-side HTML templating
- **dotenv** — Loads environment variables from `.env`

## Prerequisites

- [Node.js](https://nodejs.org/en/download) and npm
- A HubSpot Developer Test Account
- A HubSpot Private App created inside that developer test account
- [Git and GitHub](https://product.hubspot.com/blog/git-and-github-tutorial-for-beginners)

## Required Private App Permissions

Enable all of the following scopes on your HubSpot Private App:

- `crm.schemas.custom.read`
- `crm.schemas.custom.write`
- `crm.objects.custom.read`
- `crm.objects.custom.write`
- `crm.objects.contacts.read`
- `crm.objects.contacts.write`

## Custom Object Setup Instructions

1. In your HubSpot Developer Test Account (`248029475`), open **Settings > Data Management > Objects > Custom Objects** and create a **Courses** custom object (`2-272639603`).
2. Configure at least **three custom properties** on the Courses custom object, including:
   - **Display name:** `Name`
   - **Internal name:** `name`
   - **Type:** `string`
   - **Field type:** `text`
3. Add at least two additional custom properties for your Courses object. The app reads the schema dynamically from HubSpot and filters out hidden and HubSpot system properties.

## Installation

1. Clone your forked repository and open the project directory.
2. Install dependencies:

   ```bash
   npm install
   ```

## Environment Variable Setup

1. Copy `.env.example` to `.env` in the project root (never commit `.env` or any token):

   ```env
   PRIVATE_APP_ACCESS=your_private_app_access_token
   HUBSPOT_COURSE_OBJECT_TYPE=your_custom_object_type_id
   PORT=3000
   ```

2. Replace the placeholders in `.env` with your actual HubSpot Private App access token and custom object type ID (for example, `2-272639603`).

## Running the Application

Start the server using:

```bash
npm start
```

Or run the development script:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Application Routes

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Fetches custom object schema/properties, records, and associated Contacts from HubSpot, then renders `views/homepage.pug` as an HTML table with an **Add to this table** link. |
| `GET` | `/update-cobj` | Fetches custom object schema/properties and HubSpot Contacts (plus optional existing record by `?id=`) and renders `views/updates.pug` with title `Update Custom Object Form \| Integrating With HubSpot I Practicum`. |
| `POST` | `/update-cobj` | Validates required fields, excludes empty optional fields on creation and system/read-only properties, creates (or updates) the record in HubSpot, syncs optional Contact association, and redirects to `/`. |

## HubSpot API Integration

All requests go to `https://api.hubapi.com` using `Authorization: Bearer <PRIVATE_APP_ACCESS>`:

- **Schema:** `GET /crm/v3/schemas/{objectTypeId}` (and fallback `GET /crm/v3/properties/{objectTypeId}`)
- **List Records:** `GET /crm/v3/objects/{objectTypeId}`
- **Create / Update Record:** `POST /crm/v3/objects/{objectTypeId}` and `PATCH /crm/v3/objects/{objectTypeId}/{recordId}`
- **Contacts & Associations:** `GET /crm/v3/objects/contacts`, `GET /crm/v4/associations/{objectTypeId}/contacts/labels`, `PUT /crm/v4/objects/{objectTypeId}/{courseId}/associations/contacts/{contactId}`, and `DELETE` on edit when replacing/clearing an association
- **Error Handling:** Handles `400`, `401`, `403`, `404`, and `429` HubSpot API responses with clear status codes and error messages rendered via `views/error.pug`.

## Tips & Requirements

- Commit frequently on a working branch and merge into `main` before submitting.
- Never commit `.env` or any private app access token to GitHub.
- All work must be your own, with at least two new routes in `index.js`, Pug templates for homepage and form updates, and a valid test account link in `README.md`.
