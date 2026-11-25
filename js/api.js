/**
 * js/api.js
 * ---------------------------------------------------------
 * Central REST API layer for the Employee Management App.
 * Contains all fetch() calls to the EmployeeApp backend.
 */

const API_BASE = 'https://api.freeprojectapi.com/api/EmployeeApp';

/**
 * Helper function that parses a fetch() Response and handles:
 * 1. HTTP error status codes (400, 404, 500, etc.)
 * 2. Both standard ApiResponse wrappers ({ result, message, data })
 *    and direct JSON arrays or objects.
 */
async function handleApiResponse(response) {
  let body = null;

  // Read response text first so empty responses do not crash response.json()
  const rawText = await response.text();
  if (rawText) {
    try {
      body = JSON.parse(rawText);
    } catch (parseError) {
      // Response was plain text rather than JSON
      body = { message: rawText };
    }
  }

  // Handle non-2xx HTTP status codes (e.g., 400, 404, 500)
  if (!response.ok) {
    console.error(`API Error (${response.status}):`, body || rawText);
    const errorMessage = extractErrorMessage(body, response.status, rawText);
    throw new Error(errorMessage);
  }

  // Handle standard ApiResponse wrapper: { result: true/false, message, data }
  if (body && typeof body === 'object' && !Array.isArray(body) && 'result' in body) {
    if (body.result === false) {
      throw new Error(body.message || 'The server could not complete the request.');
    }
    return body.data !== undefined ? body.data : body;
  }

  // Otherwise return the direct JSON array or object
  return body;
}

/**
 * Extracts a clear, human-readable error message from API error payloads,
 * including ASP.NET Core validation ProblemDetails ({ title, errors }).
 */
function extractErrorMessage(body, statusCode, rawText) {
  if (body && typeof body === 'object') {
    // 1. ASP.NET Core validation errors object: { errors: { Field: ["msg1", "msg2"] } }
    if (body.errors && typeof body.errors === 'object') {
      const messages = [];
      const fields = Object.keys(body.errors);

      for (let i = 0; i < fields.length; i++) {
        const field = fields[i];
        const fieldErrors = body.errors[field];

        if (Array.isArray(fieldErrors)) {
          for (let j = 0; j < fieldErrors.length; j++) {
            messages.push(`${field}: ${fieldErrors[j]}`);
          }
        } else if (fieldErrors) {
          messages.push(`${field}: ${fieldErrors}`);
        }
      }

      if (messages.length > 0) {
        return messages.join(' | ');
      }
    }

    // 2. Standard message / detail / title fields
    if (body.message) {
      return body.message;
    }
    if (body.detail) {
      return body.detail;
    }
    if (body.title) {
      return body.title;
    }
  }

  if (rawText && rawText.trim() !== '') {
    return rawText.trim();
  }

  if (statusCode === 400) {
    return 'Invalid request data (400). Please check the form fields.';
  }
  if (statusCode === 404) {
    return 'Requested record was not found (404).';
  }
  if (statusCode >= 500) {
    return `Server error (${statusCode}). Please try again later.`;
  }
  return `Request failed with status ${statusCode}.`;
}

/**
 * Wraps fetch() to catch network / CORS errors with a friendly message.
 */
async function sendRequest(url, options) {
  try {
    const response = await fetch(url, options);
    return await handleApiResponse(response);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        'Unable to reach the API server. Please check your internet connection or CORS settings.'
      );
    }
    throw error;
  }
}

/**
 * 1. GET /GetDepartments
 * Fetches all departments for dropdowns and the filter bar.
 */
async function fetchDepartments() {
  const url = `${API_BASE}/GetDepartments`;
  const data = await sendRequest(url, { method: 'GET' });
  return Array.isArray(data) ? data : [];
}

/**
 * 2. GET /GetDesignationsByDeptId?deptId={deptId}
 * Fetches designations that belong to a specific department.
 */
async function fetchDesignationsByDeptId(deptId) {
  const url = `${API_BASE}/GetDesignationsByDeptId?deptId=${encodeURIComponent(deptId)}`;
  const data = await sendRequest(url, { method: 'GET' });
  return Array.isArray(data) ? data : [];
}

/**
 * 3. GET /GetEmployees
 * Fetches the full list of employees.
 */
async function fetchEmployees() {
  const url = `${API_BASE}/GetEmployees`;
  const data = await sendRequest(url, { method: 'GET' });
  return Array.isArray(data) ? data : [];
}

/**
 * 4. GET /{id}
 * Fetches a single employee's full details by ID.
 */
async function fetchEmployeeById(id) {
  const url = `${API_BASE}/${encodeURIComponent(id)}`;
  return await sendRequest(url, { method: 'GET' });
}

/**
 * 5. POST /CreateEmployee
 * Creates a new employee record with a JSON body.
 */
async function createEmployee(employeePayload) {
  const url = `${API_BASE}/CreateEmployee`;
  return await sendRequest(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(employeePayload)
  });
}

/**
 * 6. PUT /UpdateEmployee?id={id}
 * Updates an existing employee record (ID in query string, fields in JSON body).
 */
async function updateEmployee(id, employeePayload) {
  const url = `${API_BASE}/UpdateEmployee?id=${encodeURIComponent(id)}`;
  return await sendRequest(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(employeePayload)
  });
}

/**
 * 7. DELETE /DeleteEmployee?id={id}
 * Deletes an employee record by ID (passed as a query parameter).
 */
async function deleteEmployee(id) {
  const url = `${API_BASE}/DeleteEmployee?id=${encodeURIComponent(id)}`;
  return await sendRequest(url, {
    method: 'DELETE'
  });
}
