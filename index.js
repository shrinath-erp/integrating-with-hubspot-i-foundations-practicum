require('dotenv').config();
const express = require('express');
const axios = require('axios');
const app = express();

app.set('view engine', 'pug');
app.use(express.static(__dirname + '/public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const HUBSPOT_API = 'https://api.hubapi.com';

function hubSpotConfig() {
    const privateAppAccess = (process.env.PRIVATE_APP_ACCESS || '').trim();
    const courseObjectType = (process.env.HUBSPOT_COURSE_OBJECT_TYPE || '').trim();

    if (!privateAppAccess) {
        const error = new Error('Missing PRIVATE_APP_ACCESS. Set your HubSpot private app access token in .env.');
        error.statusCode = 503;
        throw error;
    }

    if (!courseObjectType) {
        const error = new Error('Missing HUBSPOT_COURSE_OBJECT_TYPE. Set your HubSpot custom object type ID in .env.');
        error.statusCode = 503;
        throw error;
    }

    return {
        courseObjectType,
        headers: {
            Authorization: `Bearer ${privateAppAccess}`,
            'Content-Type': 'application/json'
        }
    };
}

async function getCourseSchema({ courseObjectType, headers }) {
    const url = `${HUBSPOT_API}/crm/v3/schemas/${encodeURIComponent(courseObjectType)}`;
    const response = await axios.get(url, { headers });
    return response.data;
}

async function getCourseProperties({ courseObjectType, headers }) {
    const url = `${HUBSPOT_API}/crm/v3/properties/${encodeURIComponent(courseObjectType)}`;
    const response = await axios.get(url, { headers });
    return response.data.results || [];
}

function formatContactDisplay(contact) {
    const props = (contact && contact.properties) || {};
    const fullName = [props.firstname, props.lastname].filter(Boolean).join(' ').trim();
    const email = (props.email || '').trim();

    if (fullName && email) {
        return { name: fullName, label: `${fullName} (${email})` };
    }
    if (fullName) {
        return { name: fullName, label: fullName };
    }
    if (email) {
        return { name: email, label: email };
    }
    return { name: `Contact ${contact.id}`, label: `Contact ${contact.id}` };
}

async function getContacts({ headers }) {
    const url = `${HUBSPOT_API}/crm/v3/objects/contacts`;
    const response = await axios.get(url, {
        headers,
        params: {
            limit: 100,
            properties: 'firstname,lastname,email'
        }
    });

    return (response.data.results || []).map((contact) => {
        const display = formatContactDisplay(contact);
        return {
            id: String(contact.id),
            name: display.name,
            label: display.label
        };
    });
}

async function getContactAssociationDefinition(config, schema) {
    const labelsUrl = `${HUBSPOT_API}/crm/v4/associations/${encodeURIComponent(config.courseObjectType)}/contacts/labels`;
    try {
        const response = await axios.get(labelsUrl, { headers: config.headers });
        const results = response.data.results || [];
        const preferred = results.find((item) => item.category === 'USER_DEFINED' && item.label == null) || results[0];
        if (preferred && preferred.typeId != null) {
            return {
                associationCategory: preferred.category || 'USER_DEFINED',
                associationTypeId: Number(preferred.typeId)
            };
        }
    } catch (error) {
        if (error.response && error.response.status !== 404) {
            throw error;
        }
    }

    const schemaAssoc = (schema.associations || []).find(
        (assoc) => assoc.fromObjectTypeId === config.courseObjectType && (assoc.toObjectTypeId === '0-1' || assoc.toObjectTypeId === 'contacts')
    );
    if (schemaAssoc && schemaAssoc.id != null) {
        return {
            associationCategory: 'USER_DEFINED',
            associationTypeId: Number(schemaAssoc.id)
        };
    }

    const err = new Error('The Courses custom object is not associated with Contacts in HubSpot.');
    err.statusCode = 400;
    throw err;
}

async function associateCourseWithContact(config, schema, courseId, contactId) {
    const definition = await getContactAssociationDefinition(config, schema);
    const url = `${HUBSPOT_API}/crm/v4/objects/${encodeURIComponent(config.courseObjectType)}/${encodeURIComponent(courseId)}/associations/contacts/${encodeURIComponent(contactId)}`;
    await axios.put(url, [definition], { headers: config.headers });
}

async function removeCourseContactAssociation(config, courseId, contactId) {
    const url = `${HUBSPOT_API}/crm/v4/objects/${encodeURIComponent(config.courseObjectType)}/${encodeURIComponent(courseId)}/associations/contacts/${encodeURIComponent(contactId)}`;
    await axios.delete(url, { headers: config.headers });
}

async function syncCourseContactAssociation(config, schema, courseId, nextContactId) {
    const recordUrl = `${HUBSPOT_API}/crm/v3/objects/${encodeURIComponent(config.courseObjectType)}/${encodeURIComponent(courseId)}`;
    const existingRes = await axios.get(recordUrl, {
        headers: config.headers,
        params: { associations: 'contacts' }
    });
    const existingIds = extractAssociatedContactIds(existingRes.data);

    for (const existingId of existingIds) {
        if (existingId !== nextContactId) {
            await removeCourseContactAssociation(config, courseId, existingId);
        }
    }

    if (nextContactId && !existingIds.includes(nextContactId)) {
        await associateCourseWithContact(config, schema, courseId, nextContactId);
    }
}

function isCustomEditableProperty(property, primaryDisplayProperty) {
    if (!property || !property.name) {
        return false;
    }
    if (property.modificationMetadata && property.modificationMetadata.readOnlyValue) {
        return false;
    }
    if (property.hidden || property.name.startsWith('hs_') || property.name === 'hubspot_owner_id') {
        return false;
    }
    if (property.hubspotDefined && property.name !== 'name' && property.name !== primaryDisplayProperty) {
        return false;
    }
    return true;
}

function normalizePropertyOptions(options) {
    if (!Array.isArray(options)) {
        return [];
    }
    return options
        .filter((option) => option && !option.hidden)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
}

function editableProperties(schema, propertyList) {
    const primary = schema.primaryDisplayProperty || 'name';
    const rawProperties = (propertyList && propertyList.length) ? propertyList : (schema.properties || []);
    const filtered = rawProperties
        .filter((property) => isCustomEditableProperty(property, primary))
        .map((property) => ({
            ...property,
            options: normalizePropertyOptions(property.options)
        }));
    return filtered.sort((a, b) => {
        if (a.name === 'name' || a.name === primary) return -1;
        if (b.name === 'name' || b.name === primary) return 1;
        return 0;
    });
}

async function fetchSchemaAndProperties(config) {
    const schema = await getCourseSchema(config);
    let propertyList = [];
    try {
        propertyList = await getCourseProperties(config);
    } catch (error) {
        if (!schema.properties || !schema.properties.length) {
            throw error;
        }
    }
    return {
        schema,
        properties: editableProperties(schema, propertyList)
    };
}

function formatHubSpotError(error) {
    if (error.response) {
        const status = error.response.status;
        const hubSpotMessage = error.response.data && error.response.data.message;
        const detail = hubSpotMessage ? `: ${hubSpotMessage}` : '';

        if (status === 400) {
            return { statusCode: 400, message: `Invalid HubSpot API request (400)${detail}` };
        }
        if (status === 401) {
            return { statusCode: 401, message: 'HubSpot authentication failed (401). Check PRIVATE_APP_ACCESS in .env.' };
        }
        if (status === 403) {
            return { statusCode: 403, message: `HubSpot permission denied (403). Check your private app scopes${detail}` };
        }
        if (status === 404) {
            return { statusCode: 404, message: `HubSpot resource not found (404). Check HUBSPOT_COURSE_OBJECT_TYPE in .env${detail}` };
        }
        if (status === 429) {
            return { statusCode: 429, message: 'HubSpot API rate limit reached (429). Please wait and try again.' };
        }
        return {
            statusCode: status || 502,
            message: hubSpotMessage || 'HubSpot API request failed.'
        };
    }

    return {
        statusCode: error.statusCode || 500,
        message: error.message || 'An unexpected error occurred.'
    };
}

function renderRouteError(res, error, contextPrefix) {
    const formatted = formatHubSpotError(error);
    const message = contextPrefix ? `${contextPrefix}: ${formatted.message}` : formatted.message;
    console.error('Course request failed:', message);
    res.status(formatted.statusCode).render('error', {
        title: 'Course request failed',
        message
    });
}

function inputTypeForProperty(property) {
    if (property.type === 'number') return 'number';
    if (property.type === 'date' || property.type === 'datetime') return 'date';
    if (property.fieldType === 'email') return 'email';
    if (property.fieldType === 'url') return 'url';
    return 'text';
}

function extractAssociatedContactIds(record) {
    const results = record && record.associations && record.associations.contacts && record.associations.contacts.results;
    if (!Array.isArray(results)) {
        return [];
    }
    return [...new Set(results.map((item) => String(item.id)))];
}

async function safeGetContacts(config) {
    try {
        return await getContacts(config);
    } catch (error) {
        console.warn('Skipping Contacts lookup:', formatHubSpotError(error).message);
        return [];
    }
}

function formatPropertyDisplayValue(property, rawValue) {
    if (rawValue == null || rawValue === '') {
        return '';
    }
    const stringValue = String(rawValue);
    if (property.type === 'bool' || property.type === 'boolean') {
        if (stringValue === 'true') return 'Yes';
        if (stringValue === 'false') return 'No';
    }
    if (Array.isArray(property.options) && property.options.length) {
        const match = property.options.find((option) => option.value === stringValue);
        if (match && match.label) {
            return match.label;
        }
    }
    return stringValue;
}

// Route 1: fetch custom object records (with Contact associations) and render homepage table.
app.get('/', async (req, res) => {
    try {
        const config = hubSpotConfig();
        const [{ properties }, contacts] = await Promise.all([
            fetchSchemaAndProperties(config),
            safeGetContacts(config)
        ]);
        const contactNameById = new Map(contacts.map((contact) => [contact.id, contact.name]));

        const url = `${HUBSPOT_API}/crm/v3/objects/${encodeURIComponent(config.courseObjectType)}`;
        const response = await axios.get(url, {
            headers: config.headers,
            params: {
                limit: 100,
                properties: properties.map((property) => property.name).join(','),
                associations: 'contacts'
            }
        });

        const courses = (response.data.results || []).map((course) => {
            const contactIds = extractAssociatedContactIds(course);
            const associatedContact = contactIds
                .map((id) => contactNameById.get(id) || `Contact ${id}`)
                .join(', ');
            const displayProperties = {};
            properties.forEach((property) => {
                const rawValue = course.properties ? course.properties[property.name] : '';
                displayProperties[property.name] = formatPropertyDisplayValue(property, rawValue);
            });
            return {
                ...course,
                displayProperties,
                associatedContact
            };
        });

        res.render('homepage', {
            title: 'Courses | Integrating With HubSpot I Practicum',
            courses,
            properties
        });
    } catch (error) {
        renderRouteError(res, error);
    }
});

// Route 2: render the custom object creation (or edit) form with Contacts dropdown.
app.get('/update-cobj', async (req, res) => {
    try {
        const config = hubSpotConfig();
        const [{ schema, properties }, contacts] = await Promise.all([
            fetchSchemaAndProperties(config),
            safeGetContacts(config)
        ]);
        const recordId = req.query.id;
        let record = null;

        if (recordId) {
            const url = `${HUBSPOT_API}/crm/v3/objects/${encodeURIComponent(config.courseObjectType)}/${encodeURIComponent(recordId)}`;
            const response = await axios.get(url, {
                headers: config.headers,
                params: {
                    properties: properties.map((property) => property.name).join(','),
                    associations: 'contacts'
                }
            });
            record = response.data;
        }

        const requiredProperties = new Set(schema.requiredProperties || []);
        const primary = schema.primaryDisplayProperty || 'name';
        const associatedIds = extractAssociatedContactIds(record);

        res.render('updates', {
            title: 'Update Custom Object Form | Integrating With HubSpot I Practicum',
            properties: properties.map((property) => ({
                ...property,
                inputType: inputTypeForProperty(property),
                required: requiredProperties.has(property.name) || property.name === 'name' || property.name === primary,
                value: record && record.properties ? (record.properties[property.name] || '') : ''
            })),
            contacts,
            selectedContactId: associatedIds[0] || '',
            recordId: record ? record.id : ''
        });
    } catch (error) {
        renderRouteError(res, error);
    }
});

// Preserve legacy /courses/form route as a redirect to /update-cobj.
app.get('/courses/form', (req, res) => {
    const query = req.query.id ? `?id=${encodeURIComponent(req.query.id)}` : '';
    res.redirect(`/update-cobj${query}`);
});

// Route 3: create a new CRM record (or update an existing one), manage Contact association, and redirect home.
async function handleUpsertCourse(req, res) {
    let createdOrUpdatedId = null;
    try {
        const config = hubSpotConfig();
        const { schema, properties } = await fetchSchemaAndProperties(config);
        const recordId = req.body.recordId ? String(req.body.recordId).trim() : '';
        const contactId = req.body.contactId ? String(req.body.contactId).trim() : '';
        const values = {};

        properties.forEach((property) => {
            if (Object.prototype.hasOwnProperty.call(req.body, property.name)) {
                const trimmedValue = String(req.body[property.name]).trim();
                if (recordId || trimmedValue !== '') {
                    values[property.name] = trimmedValue;
                }
            }
        });

        if (!recordId) {
            const requiredSet = new Set(schema.requiredProperties || []);
            if (properties.some((property) => property.name === 'name')) {
                requiredSet.add('name');
            }
            const missingProperty = Array.from(requiredSet).find((name) => !String(values[name] || '').trim());
            if (missingProperty) {
                const error = new Error(`Please provide a value for the required property "${missingProperty}".`);
                error.statusCode = 400;
                throw error;
            }
        }

        const url = `${HUBSPOT_API}/crm/v3/objects/${encodeURIComponent(config.courseObjectType)}`;
        if (recordId) {
            await axios.patch(`${url}/${encodeURIComponent(recordId)}`, { properties: values }, { headers: config.headers });
            createdOrUpdatedId = recordId;
            await syncCourseContactAssociation(config, schema, recordId, contactId);
        } else {
            const createRes = await axios.post(url, { properties: values }, { headers: config.headers });
            createdOrUpdatedId = createRes.data && createRes.data.id;
            if (contactId && createdOrUpdatedId) {
                await associateCourseWithContact(config, schema, createdOrUpdatedId, contactId);
            }
        }

        res.redirect('/');
    } catch (error) {
        const prefix = createdOrUpdatedId
            ? 'Course record was saved, but updating the Contact association failed'
            : null;
        renderRouteError(res, error, prefix);
    }
}

app.post('/update-cobj', (req, res) => handleUpsertCourse(req, res));
app.post('/courses', (req, res) => handleUpsertCourse(req, res));

if (require.main === module) {
    const port = process.env.PORT || 3000;
    app.listen(port, () => {
        console.log(`Listening on http://localhost:${port}`);
    });
}

module.exports = app;
