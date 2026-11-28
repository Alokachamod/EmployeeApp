const API_BASE = 'https://api.freeprojectapi.com/api/EmployeeApp';

async function readResponse(res) {
  const text = await res.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!res.ok) {
    let msg = 'Request failed (' + res.status + ')';

    if (data && data.errors) {
      msg = Object.values(data.errors).flat().join(', ');
    } else if (data && data.message) {
      msg = data.message;
    } else if (data && data.title) {
      msg = data.title;
    }

    throw new Error(msg);
  }

  if (data && typeof data === 'object' && 'result' in data) {
    if (data.result === false) {
      throw new Error(data.message || 'Operation failed.');
    }
    return data.data !== undefined ? data.data : data;
  }

  return data;
}

async function fetchDepartments() {
  const res = await fetch(API_BASE + '/GetDepartments');
  const data = await readResponse(res);
  return Array.isArray(data) ? data : [];
}

async function fetchDesignationsByDeptId(deptId) {
  const res = await fetch(API_BASE + '/GetDesignationsByDeptId?deptId=' + deptId);
  const data = await readResponse(res);
  return Array.isArray(data) ? data : [];
}

async function fetchEmployees() {
  const res = await fetch(API_BASE + '/GetEmployees');
  const data = await readResponse(res);
  return Array.isArray(data) ? data : [];
}

async function fetchEmployeeById(id) {
  const res = await fetch(API_BASE + '/' + id);
  return await readResponse(res);
}

async function createEmployee(employee) {
  const res = await fetch(API_BASE + '/CreateEmployee', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(employee)
  });
  return await readResponse(res);
}

async function updateEmployee(id, employee) {
  const res = await fetch(API_BASE + '/UpdateEmployee?id=' + id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(employee)
  });
  return await readResponse(res);
}

async function deleteEmployee(id) {
  const res = await fetch(API_BASE + '/DeleteEmployee?id=' + id, {
    method: 'DELETE'
  });
  return await readResponse(res);
}
