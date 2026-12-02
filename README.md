# Welcome to the Integrating With HubSpot I: Foundations Practicum

This repository is for the Integrating With HubSpot I: Foundations course. This practicum is one of two requirements for receiving your Integrating With HubSpot I: Foundations certification. You must also take the exam and receive a passing grade (at least 75%).

To read the full directions, please go to the [practicum instructions](https://app.hubspot.com/academy/l/tracks/1092124/1093824/5493?language=en).

**HubSpot developer test account custom object (Courses):** [Open Courses in HubSpot](https://app-na2.hubspot.com/contacts/248029475/objects/2-272639603/views/all/list)

## Run the practicum app

1. Create a private app in the same HubSpot account as your Courses object. Enable the `crm.schemas.custom.read`, `crm.objects.custom.read`, and `crm.objects.custom.write` scopes.
2. Set the private app token and the Courses object type in your environment. Do not commit the token.

   PowerShell:

   ```powershell
   $env:PRIVATE_APP_ACCESS = "your-new-private-app-token"
   $env:HUBSPOT_COURSE_OBJECT_TYPE = "2-272639603"
   npm start
   ```

   `HUBSPOT_COURSE_OBJECT_TYPE` must be the custom object's API object type ID or fully qualified name (for example, `2-1234567` or `p1234567_courses`). The app defaults to `courses` if it is not set.
3. Open [http://localhost:3000](http://localhost:3000). The app reads the object's properties from HubSpot to build the course list and create/edit form.

___
## Tips:
- Commit to your repository often. Even if you make small tweaks to your code, itâ€™s best to be committing to your repository frequently.
- The subject of the custom object is up to you. Feel free to get creative!
- Please create a test account and configure your private app access token as an environment variable; do not put it in your repository.
- Ensure you re-merge any working branches into the main branch.
- DO NOT ADD YOUR PRIVATE APP TOKEN TO YOUR REPOSITORY.

## Pre-requisites:
- Using [Node](https://nodejs.org/en/download) and node packages
- Using [Express](https://expressjs.com/en/starter/installing.html)
- Using [Axios](https://axios-http.com/docs/intro)
- Using [Pug templating system](https://pugjs.org/api/getting-started.html)
- Using the command line
- Using [Git and GitHub](https://product.hubspot.com/blog/git-and-github-tutorial-for-beginners)

## Requirements
- All work must be your own. During the grading process we will check the revision history. Submissions that do not meet this requirement will not be considered.
- You must have at least two new routes in your index.js file and one new pug template for the homepage.
- You must create a developer test account and link to it in your README.md file. Submissions that do not meet this requirement will not be considered.
