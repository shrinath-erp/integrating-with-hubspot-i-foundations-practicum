const express = require('express');
const axios = require('axios');
const app = express();

app.set('view engine', 'pug');
app.use(express.static(__dirname + '/public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const HUBSPOT_API = 'https://api.hubapi.com';
const PRIVATE_APP_ACCESS = process.env.PRIVATE_APP_ACCESS;
const COURSE_OBJECT_TYPE = process.env.HUBSPOT_COURSE_OBJECT_TYPE || 'courses';

function hubSpotHeaders() {
    if (!PRIVATE_APP_ACCESS) {
        const error = new Error('Set the PRIVATE_APP_ACCESS environment variable to your HubSpot private app token.');
        error.statusCode = 503;
        throw error;
    }

    return {
        Authorization: `Bearer ${PRIVATE_APP_ACCESS}`,
        'Content-Type': 'application/json'
    };
}

async function getCourseSchema(headers) {
    const url = `${HUBSPOT_API}/crm-object-schemas/v3/schemas/${encodeURIComponent(COURSE_OBJECT_TYPE)}`;
    const response = await axios.get(url, { headers });
    return response.data;
}

function editableProperties(schema) {
    return (schema.properties || []).filter((property) => (
        property.name &&
        !(property.modificationMetadata && property.modificationMetadata.readOnlyValue)
    ));
}

function renderRouteError(res, error) {
    const hubSpotMessage = error.response && error.response.data && error.response.data.message;
    const message = hubSpotMessage || error.message || 'An unexpected error occurred.';

    console.error('Course request failed:', message);
    res.status(error.statusCode || (error.response ? 502 : 500)).render('error', {
        title: 'Course request failed',
        message
    });
}

// Route 1: list course records on the homepage.
app.get('/', async (req, res) => {
    try {
        const headers = hubSpotHeaders();
        const schema = await getCourseSchema(headers);
        const properties = editableProperties(schema);
        const url = `${HUBSPOT_API}/crm/v3/objects/${encodeURIComponent(COURSE_OBJECT_TYPE)}`;
        const response = await axios.get(url, {
            headers,
            params: {
                limit: 100,
                properties: properties.map((property) => property.name).join(',')
            }
        });

        res.render('courses', {
            title: 'Courses | HubSpot',
            courses: response.data.results,
            properties
        });
    } catch (error) {
        renderRouteError(res, error);
    }
});

// Route 2: render a blank form or load a course for editing.
app.get('/courses/form', async (req, res) => {
    try {
        const headers = hubSpotHeaders();
        const schema = await getCourseSchema(headers);
        const properties = editableProperties(schema);
        const recordId = req.query.id;
        let record = null;

        if (recordId) {
            const url = `${HUBSPOT_API}/crm/v3/objects/${encodeURIComponent(COURSE_OBJECT_TYPE)}/${encodeURIComponent(recordId)}`;
            const response = await axios.get(url, {
                headers,
                params: { properties: properties.map((property) => property.name).join(',') }
            });
            record = response.data;
        }

        const requiredProperties = new Set(schema.requiredProperties || []);
        res.render('course-form', {
            title: record ? 'Edit course | HubSpot' : 'Add course | HubSpot',
            properties: properties.map((property) => ({
                ...property,
                required: requiredProperties.has(property.name),
                value: record ? (record.properties[property.name] || '') : ''
            })),
            recordId: record ? record.id : ''
        });
    } catch (error) {
        renderRouteError(res, error);
    }
});

// Route 3: create a course or update the record selected by the edit form.
app.post('/courses', async (req, res) => {
    try {
        const headers = hubSpotHeaders();
        const schema = await getCourseSchema(headers);
        const properties = editableProperties(schema);
        const values = {};

        properties.forEach((property) => {
            if (Object.prototype.hasOwnProperty.call(req.body, property.name)) {
                values[property.name] = req.body[property.name];
            }
        });

        if (!req.body.recordId) {
            const requiredProperties = schema.requiredProperties || [];
            const missingProperty = requiredProperties.find((name) => !String(values[name] || '').trim());
            if (missingProperty) {
                const error = new Error(`Please provide a value for the required property "${missingProperty}".`);
                error.statusCode = 400;
                throw error;
            }
        }

        const url = `${HUBSPOT_API}/crm/v3/objects/${encodeURIComponent(COURSE_OBJECT_TYPE)}`;
        if (req.body.recordId) {
            await axios.patch(`${url}/${encodeURIComponent(req.body.recordId)}`, { properties: values }, { headers });
        } else {
            await axios.post(url, { properties: values }, { headers });
        }

        res.redirect('/');
    } catch (error) {
        renderRouteError(res, error);
    }
});

if (require.main === module) {
    app.listen(process.env.PORT || 3000, () => {
        console.log(`Listening on http://localhost:${process.env.PORT || 3000}`);
    });
}

module.exports = app;