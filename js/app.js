/**
 * js/app.js
 * ---------------------------------------------------------
 * UI, DOM manipulation, form validation, search/filter,
 * and event handlers for the Employee Management App.
 */

// In-memory data lists used for rendering, filtering, and lookups
let allEmployees = [];
let allDepartments = [];
let editingEmployeeRecord = null;
let pendingDeleteEmployeeId = null;
let currentViewingEmployeeId = null;

// Bootstrap Modal instances (initialized on DOMContentLoaded)
let employeeFormModal = null;
let viewEmployeeModal = null;
let deleteConfirmModal = null;

/**
 * Entry point: initializes Bootstrap modals, attaches event listeners,
 * and loads initial departments and employees from the REST API.
 */
document.addEventListener('DOMContentLoaded', async function () {
  employeeFormModal = new bootstrap.Modal(document.getElementById('employeeFormModal'));
  viewEmployeeModal = new bootstrap.Modal(document.getElementById('viewEmployeeModal'));
  deleteConfirmModal = new bootstrap.Modal(document.getElementById('deleteConfirmModal'));

  bindEventListeners();
  await initializeAppData();
});

/**
 * Attaches all click, input, change, and submit event listeners.
 */
function bindEventListeners() {
  // Top bar "+ Add Employee" button
  document.getElementById('addEmployeeBtn').addEventListener('click', openAddModal);

  // Empty-state action button
  document.getElementById('emptyStateActionBtn').addEventListener('click', function () {
    const searchVal = document.getElementById('searchInput').value.trim();
    const deptVal = document.getElementById('departmentFilter').value;

    // If filters are active, reset them; otherwise open Add modal
    if (searchVal !== '' || deptVal !== '') {
      document.getElementById('searchInput').value = '';
      document.getElementById('departmentFilter').value = '';
      applyFiltersAndRender();
    } else {
      openAddModal();
    }
  });

  // Search bar and Department filter
  document.getElementById('searchInput').addEventListener('input', applyFiltersAndRender);
  document.getElementById('departmentFilter').addEventListener('change', applyFiltersAndRender);

  // Refresh button
  document.getElementById('refreshBtn').addEventListener('click', async function () {
    await initializeAppData();
    showAlert('Employee directory refreshed.', 'success');
  });

  // Dependent Department -> Designation dropdown inside the Add/Edit modal
  document.getElementById('departmentInput').addEventListener('change', async function (event) {
    const selectedDeptId = event.target.value;
    await loadDesignations(selectedDeptId);
  });

  // Add / Edit form submission
  document.getElementById('employeeForm').addEventListener('submit', handleFormSubmit);

  // Edit button inside the View Details modal
  document.getElementById('viewModalEditBtn').addEventListener('click', async function () {
    if (currentViewingEmployeeId !== null) {
      viewEmployeeModal.hide();
      await openEditModal(currentViewingEmployeeId);
    }
  });

  // Confirm Delete button inside the Delete Confirmation modal
  document.getElementById('confirmDeleteBtn').addEventListener('click', async function () {
    if (pendingDeleteEmployeeId !== null) {
      await deleteEmployeeById(pendingDeleteEmployeeId);
    }
  });
}

/**
 * Loads departments and employees when the page starts or refreshes.
 */
async function initializeAppData() {
  setApiStatus('connecting', 'Connecting...');
  await loadDepartments();
  await loadEmployees();
}

/**
 * Loads all departments via GET /GetDepartments and populates
 * both the toolbar filter dropdown and the modal form dropdown.
 */
async function loadDepartments() {
  try {
    allDepartments = await fetchDepartments();

    if (allDepartments.length > 0) {
      console.log('Sample department from GetDepartments:', allDepartments[0]);
    }

    populateDepartmentDropdowns(allDepartments);
  } catch (error) {
    setApiStatus('offline', 'API Offline');
    showAlert(`Failed to load departments: ${error.message}`, 'danger');
  }
}

/**
 * Populates the toolbar filter and form department <select> elements.
 */
function populateDepartmentDropdowns(departments) {
  const filterSelect = document.getElementById('departmentFilter');
  const formSelect = document.getElementById('departmentInput');

  const previousFilterValue = filterSelect.value;

  filterSelect.innerHTML = '<option value="">All Departments</option>';
  formSelect.innerHTML = '<option value="">Select department</option>';

  for (let i = 0; i < departments.length; i++) {
    const dept = departments[i];
    const deptId = dept.departmentId ?? dept.deptId ?? dept.id;
    const deptName = dept.departmentName || dept.deptName || `Department ${deptId}`;

    const filterOption = document.createElement('option');
    filterOption.value = String(deptId);
    filterOption.textContent = deptName;
    filterSelect.appendChild(filterOption);

    const formOption = document.createElement('option');
    formOption.value = String(deptId);
    formOption.textContent = deptName;
    formSelect.appendChild(formOption);
  }

  filterSelect.value = previousFilterValue;
}

/**
 * Loads designations for a selected department via
 * GET /GetDesignationsByDeptId?deptId={deptId}.
 * Optionally pre-selects a designationId (used when editing an employee).
 */
async function loadDesignations(deptId, selectedDesignationId) {
  const designationSelect = document.getElementById('designationInput');

  if (!deptId) {
    designationSelect.innerHTML = '<option value="">Select a department first</option>';
    designationSelect.disabled = true;
    return;
  }

  designationSelect.innerHTML = '<option value="">Loading designations...</option>';
  designationSelect.disabled = true;

  try {
    const designations = await fetchDesignationsByDeptId(deptId);
    designationSelect.innerHTML = '<option value="">Select designation</option>';

    for (let i = 0; i < designations.length; i++) {
      const item = designations[i];
      const option = document.createElement('option');
      option.value = String(item.designationId);
      option.textContent = item.designationName || `Designation ${item.designationId}`;
      designationSelect.appendChild(option);
    }

    designationSelect.disabled = false;

    if (selectedDesignationId) {
      designationSelect.value = String(selectedDesignationId);
    }
  } catch (error) {
    designationSelect.innerHTML = '<option value="">Could not load designations</option>';
    designationSelect.disabled = true;
    showFormAlert(`Failed to load designations: ${error.message}`, 'danger');
  }
}

/**
 * Loads all employees via GET /GetEmployees, updates the KPI summary cards,
 * and renders the employee table.
 */
async function loadEmployees() {
  setTableLoading(true);

  try {
    allEmployees = await fetchEmployees();

    if (allEmployees.length > 0) {
      console.log('Sample employee from GetEmployees:', allEmployees[0]);
    }

    setApiStatus('online', 'API Connected');
    updateKpiCards(allEmployees, allDepartments);
    applyFiltersAndRender();
  } catch (error) {
    setApiStatus('offline', 'API Offline');
    allEmployees = [];
    updateKpiCards([], allDepartments);
    renderEmployeeTable([]);
    showAlert(`Failed to load employees: ${error.message}`, 'danger');
  } finally {
    setTableLoading(false);
  }
}

/**
 * Filters allEmployees by the search query (name/email) and selected department,
 * then renders the filtered rows in the table.
 * Matches department safely by both ID (normalized to string) and name (case-insensitive).
 */
function applyFiltersAndRender() {
  const searchQuery = document.getElementById('searchInput').value.trim().toLowerCase();
  const deptFilterSelect = document.getElementById('departmentFilter');
  const selectedDeptId = deptFilterSelect.value;
  const selectedDeptName =
    deptFilterSelect.selectedIndex >= 0
      ? deptFilterSelect.options[deptFilterSelect.selectedIndex].textContent
      : '';

  const filtered = allEmployees.filter(function (emp) {
    // 1. Match search query against fullName or email
    const name = (emp.fullName || '').toLowerCase();
    const email = (emp.email || '').toLowerCase();
    const matchesSearch =
      searchQuery === '' || name.includes(searchQuery) || email.includes(searchQuery);

    // 2. Match selected department by ID OR by Name (fallback if API only returns departmentName)
    let matchesDept = true;
    if (selectedDeptId !== '') {
      const empDeptId = emp.departmentId ?? emp.deptId ?? '';
      const matchesById =
        String(empDeptId) !== '' && String(empDeptId) === String(selectedDeptId);

      const empDeptName = (emp.departmentName || emp.deptName || '').trim().toLowerCase();
      const matchesByName =
        empDeptName !== '' && empDeptName === selectedDeptName.trim().toLowerCase();

      matchesDept = matchesById || matchesByName;
    }

    return matchesSearch && matchesDept;
  });

  renderEmployeeTable(filtered);
}

/**
 * Calculates and displays the 4 KPI summary cards from live API data.
 */
function updateKpiCards(employees, departments) {
  const totalCount = employees.length;
  const deptCount = departments.length;

  let permanentCount = 0;
  let contractCount = 0;
  let partTimeCount = 0;
  let salarySum = 0;
  let salaryValidCount = 0;

  for (let i = 0; i < employees.length; i++) {
    const emp = employees[i];
    const type = (emp.employeeType || '').toLowerCase();

    if (type === 'permanent') {
      permanentCount++;
    } else if (type === 'contract') {
      contractCount++;
    } else if (type === 'part-time') {
      partTimeCount++;
    }

    const numericSalary = Number(emp.salary);
    if (emp.salary !== null && emp.salary !== undefined && !Number.isNaN(numericSalary) && numericSalary > 0) {
      salarySum += numericSalary;
      salaryValidCount++;
    }
  }

  const avgSalary = salaryValidCount > 0 ? salarySum / salaryValidCount : 0;

  document.getElementById('kpiTotalEmployees').textContent = String(totalCount);
  document.getElementById('kpiDepartments').textContent = String(deptCount);
  document.getElementById('kpiTypeSplit').textContent = `${permanentCount} / ${contractCount}`;

  const partTimeEl = document.getElementById('kpiPartTimeSub');
  if (partTimeCount > 0) {
    partTimeEl.textContent = `+ ${partTimeCount} Part-time`;
  } else {
    partTimeEl.textContent = '';
  }

  document.getElementById('kpiAvgSalary').textContent =
    salaryValidCount > 0 ? formatCurrency(avgSalary) : '—';
}

/**
 * Renders the employee rows into the HTML table, or displays the empty state
 * when no matching records exist.
 */
function renderEmployeeTable(employees) {
  const tableBody = document.getElementById('employeeTableBody');
  const tableWrapper = document.getElementById('tableWrapper');
  const emptyState = document.getElementById('tableEmptyState');
  const resultCount = document.getElementById('tableResultCount');

  resultCount.textContent = `Showing ${employees.length} of ${allEmployees.length}`;

  if (employees.length === 0) {
    tableBody.innerHTML = '';
    tableWrapper.classList.add('d-none');
    emptyState.classList.remove('d-none');

    const hasActiveFilter =
      document.getElementById('searchInput').value.trim() !== '' ||
      document.getElementById('departmentFilter').value !== '';

    const titleEl = document.getElementById('emptyStateTitle');
    const subtitleEl = document.getElementById('emptyStateSubtitle');
    const actionBtn = document.getElementById('emptyStateActionBtn');

    if (hasActiveFilter) {
      titleEl.textContent = 'No matching employees';
      subtitleEl.textContent = 'Try adjusting your search query or department filter.';
      actionBtn.innerHTML = '<i class="bi bi-x-circle me-1"></i>Clear Filters';
    } else {
      titleEl.textContent = 'No employees found';
      subtitleEl.textContent = 'Get started by adding your first employee to the directory.';
      actionBtn.innerHTML = '<i class="bi bi-plus-lg me-1"></i>Add Employee';
    }
    return;
  }

  emptyState.classList.add('d-none');
  tableWrapper.classList.remove('d-none');

  let rowsHtml = '';

  for (let i = 0; i < employees.length; i++) {
    const emp = employees[i];
    const id = getEmployeeId(emp);
    const fullName = emp.fullName || 'Unnamed Employee';
    const email = emp.email || '—';
    const initials = getInitials(fullName);
    const departmentName = getDepartmentName(emp);
    const designationName = emp.designationName || '—';
    const typeBadgeHtml = buildEmployeeTypeBadge(emp.employeeType);
    const formattedSalary = formatCurrency(emp.salary);
    const formattedDate = formatDate(emp.dateOfJoining);

    rowsHtml += `
      <tr>
        <td class="ps-4">
          <div class="d-flex align-items-center gap-3">
            <div class="avatar-circle">${escapeHtml(initials)}</div>
            <div>
              <div class="employee-name">${escapeHtml(fullName)}</div>
              <div class="employee-email">${escapeHtml(email)}</div>
            </div>
          </div>
        </td>
        <td>
          <div class="fw-medium">${escapeHtml(departmentName)}</div>
          <div class="small text-muted">${escapeHtml(designationName)}</div>
        </td>
        <td>${typeBadgeHtml}</td>
        <td class="fw-medium">${escapeHtml(formattedSalary)}</td>
        <td class="text-muted">${escapeHtml(formattedDate)}</td>
        <td class="text-end pe-4">
          <div class="d-inline-flex align-items-center gap-1">
            <button
              type="button"
              class="action-btn"
              title="View details"
              aria-label="View ${escapeHtml(fullName)}"
              onclick="openViewModal(${id})"
            >
              <i class="bi bi-eye"></i>
            </button>
            <button
              type="button"
              class="action-btn action-btn-edit"
              title="Edit employee"
              aria-label="Edit ${escapeHtml(fullName)}"
              onclick="openEditModal(${id})"
            >
              <i class="bi bi-pencil"></i>
            </button>
            <button
              type="button"
              class="action-btn action-btn-delete"
              title="Delete employee"
              aria-label="Delete ${escapeHtml(fullName)}"
              onclick="openDeleteModal(${id})"
            >
              <i class="bi bi-trash3"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }

  tableBody.innerHTML = rowsHtml;
}

/**
 * Opens the Add/Edit modal in "Add Employee" mode with a clean form.
 */
function openAddModal() {
  resetEmployeeForm();

  document.getElementById('employeeFormModalLabel').textContent = 'Add Employee';
  document.getElementById('employeeFormModalSubtitle').textContent =
    'Fill in the employee details below. Fields marked with * are required.';
  document.getElementById('saveBtnLabel').textContent = 'Add Employee';

  employeeFormModal.show();
}

/**
 * Fetches a single employee via GET /{id}, fills the modal form,
 * loads the matching department's designations, and opens the modal in Edit mode.
 */
async function openEditModal(id) {
  resetEmployeeForm();

  document.getElementById('employeeFormModalLabel').textContent = 'Edit Employee';
  document.getElementById('employeeFormModalSubtitle').textContent =
    'Update the employee information below and click Save Changes.';
  document.getElementById('saveBtnLabel').textContent = 'Save Changes';

  setSaveButtonLoading(true);
  employeeFormModal.show();

  try {
    const employee = await fetchEmployeeById(id);

    // Save the original record so PUT preserves any unedited required fields
    editingEmployeeRecord = employee;

    document.getElementById('employeeIdInput').value = String(getEmployeeId(employee) || id);
    document.getElementById('fullNameInput').value = employee.fullName || '';
    document.getElementById('emailInput').value = employee.email || '';
    document.getElementById('phoneInput').value = employee.phone || '';
    document.getElementById('genderInput').value = employee.gender || '';
    document.getElementById('employeeTypeInput').value = employee.employeeType || '';

    if (employee.salary !== null && employee.salary !== undefined) {
      document.getElementById('salaryInput').value = employee.salary;
    }

    if (employee.dateOfJoining) {
      document.getElementById('dateOfJoiningInput').value = toDateInputValue(employee.dateOfJoining);
    }

    const empDeptId = employee.departmentId ?? employee.deptId;
    if (empDeptId) {
      document.getElementById('departmentInput').value = String(empDeptId);
      await loadDesignations(empDeptId, employee.designationId);
    }
  } catch (error) {
    showFormAlert(`Could not load employee details: ${error.message}`, 'danger');
  } finally {
    setSaveButtonLoading(false);
  }
}

/**
 * Fetches fresh employee details via GET /{id} and opens the read-only View Modal.
 */
async function openViewModal(id) {
  currentViewingEmployeeId = id;

  const loadingEl = document.getElementById('viewModalLoading');
  const contentEl = document.getElementById('viewModalContent');

  loadingEl.classList.remove('d-none');
  contentEl.classList.add('d-none');
  viewEmployeeModal.show();

  try {
    const employee = await fetchEmployeeById(id);
    const fullName = employee.fullName || 'Unnamed Employee';

    let designationName = employee.designationName || '—';
    if (!employee.designationName && employee.departmentId && employee.designationId) {
      try {
        const designations = await fetchDesignationsByDeptId(employee.departmentId);
        for (let i = 0; i < designations.length; i++) {
          if (String(designations[i].designationId) === String(employee.designationId)) {
            designationName = designations[i].designationName;
            break;
          }
        }
      } catch (designationError) {
        // Keep fallback '—' if designation lookup fails
      }
    }

    document.getElementById('viewAvatar').textContent = getInitials(fullName);
    document.getElementById('viewFullName').textContent = fullName;
    document.getElementById('viewEmail').textContent = employee.email || '—';
    document.getElementById('viewTypeBadge').innerHTML = buildEmployeeTypeBadge(employee.employeeType);
    document.getElementById('viewDepartment').textContent = getDepartmentName(employee);
    document.getElementById('viewDesignation').textContent = designationName;
    document.getElementById('viewPhone').textContent = employee.phone || '—';
    document.getElementById('viewGender').textContent = employee.gender || '—';
    document.getElementById('viewSalary').textContent = formatCurrency(employee.salary);
    document.getElementById('viewDateOfJoining').textContent = formatDate(employee.dateOfJoining);

    loadingEl.classList.add('d-none');
    contentEl.classList.remove('d-none');
  } catch (error) {
    viewEmployeeModal.hide();
    showAlert(`Failed to fetch employee details: ${error.message}`, 'danger');
  }
}

/**
 * Opens the safe Delete Confirmation modal for the selected employee.
 */
function openDeleteModal(id) {
  pendingDeleteEmployeeId = id;

  let displayName = 'this employee';
  for (let i = 0; i < allEmployees.length; i++) {
    if (String(getEmployeeId(allEmployees[i])) === String(id)) {
      displayName = allEmployees[i].fullName || displayName;
      break;
    }
  }

  document.getElementById('deleteEmployeeName').textContent = displayName;
  deleteConfirmModal.show();
}

/**
 * Validates and submits the Add / Edit employee form.
 * Calls POST /CreateEmployee for new records or PUT /UpdateEmployee?id={id} for edits.
 */
async function handleFormSubmit(event) {
  event.preventDefault();
  clearFormAlert();

  if (!validateEmployeeForm()) {
    return;
  }

  const editId = document.getElementById('employeeIdInput').value.trim();
  const payload = buildEmployeePayload(editId);

  setSaveButtonLoading(true);

  try {
    if (editId === '') {
      await createEmployee(payload);
      employeeFormModal.hide();
      showAlert(`Employee "${payload.fullName}" was added successfully.`, 'success');
    } else {
      await updateEmployee(editId, payload);
      employeeFormModal.hide();
      showAlert(`Employee "${payload.fullName}" was updated successfully.`, 'success');
    }

    await loadEmployees();
  } catch (error) {
    showFormAlert(error.message, 'danger');
  } finally {
    setSaveButtonLoading(false);
  }
}

/**
 * Deletes an employee via DELETE /DeleteEmployee?id={id} and refreshes the table.
 */
async function deleteEmployeeById(id) {
  const deleteBtn = document.getElementById('confirmDeleteBtn');
  const spinner = document.getElementById('deleteBtnSpinner');

  deleteBtn.disabled = true;
  spinner.classList.remove('d-none');

  try {
    await deleteEmployee(id);
    deleteConfirmModal.hide();
    showAlert('Employee deleted successfully.', 'success');
    await loadEmployees();
  } catch (error) {
    deleteConfirmModal.hide();
    showAlert(`Failed to delete employee: ${error.message}`, 'danger');
  } finally {
    deleteBtn.disabled = false;
    spinner.classList.add('d-none');
    pendingDeleteEmployeeId = null;
  }
}

/**
 * Validates required and optional form fields according to the API specification.
 * Returns true if all inputs are valid, or false otherwise.
 */
function validateEmployeeForm() {
  let isValid = true;

  const fullNameInput = document.getElementById('fullNameInput');
  const emailInput = document.getElementById('emailInput');
  const phoneInput = document.getElementById('phoneInput');
  const salaryInput = document.getElementById('salaryInput');

  // Clear previous validation states
  fullNameInput.classList.remove('is-invalid');
  emailInput.classList.remove('is-invalid');
  phoneInput.classList.remove('is-invalid');
  salaryInput.classList.remove('is-invalid');

  // 1. Full Name: required, max 150 characters
  const fullName = fullNameInput.value.trim();
  if (fullName === '' || fullName.length > 150) {
    fullNameInput.classList.add('is-invalid');
    isValid = false;
  }

  // 2. Email: required, valid email format
  const email = emailInput.value.trim();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (email === '' || !emailPattern.test(email)) {
    emailInput.classList.add('is-invalid');
    isValid = false;
  }

  // 3. Phone: optional, but if entered must be a 10-digit number
  const phone = phoneInput.value.trim();
  if (phone !== '' && !/^\d{10}$/.test(phone)) {
    phoneInput.classList.add('is-invalid');
    isValid = false;
  }

  // 4. Salary: optional, but if entered must be >= 0
  const salaryVal = salaryInput.value.trim();
  if (salaryVal !== '' && (Number.isNaN(Number(salaryVal)) || Number(salaryVal) < 0)) {
    salaryInput.classList.add('is-invalid');
    isValid = false;
  }

  return isValid;
}

/**
 * Builds the exact camelCase JSON payload expected by POST /CreateEmployee
 * and PUT /UpdateEmployee?id={id}.
 * When editing, preserves unedited fields from GET /{id} and includes the numeric ID.
 */
function buildEmployeePayload(editId) {
  const fullName = document.getElementById('fullNameInput').value.trim();
  const email = document.getElementById('emailInput').value.trim();
  const phone = document.getElementById('phoneInput').value.trim();
  const gender = document.getElementById('genderInput').value;
  const dateOfJoiningVal = document.getElementById('dateOfJoiningInput').value;
  const departmentVal = document.getElementById('departmentInput').value;
  const designationVal = document.getElementById('designationInput').value;
  const employeeType = document.getElementById('employeeTypeInput').value;
  const salaryVal = document.getElementById('salaryInput').value.trim();

  // Format date input (YYYY-MM-DD) as a valid ISO date-time string for ASP.NET Core
  let dateOfJoiningIso = null;
  if (dateOfJoiningVal !== '') {
    dateOfJoiningIso = `${dateOfJoiningVal}T00:00:00`;
  }

  const formFields = {
    fullName: fullName,
    email: email,
    phone: phone !== '' ? phone : null,
    gender: gender !== '' ? gender : null,
    dateOfJoining: dateOfJoiningIso,
    departmentId: departmentVal !== '' ? Number(departmentVal) : null,
    designationId: designationVal !== '' ? Number(designationVal) : null,
    employeeType: employeeType !== '' ? employeeType : null,
    salary: salaryVal !== '' ? Number(salaryVal) : null
  };

  // For POST (Add Employee), return the clean form fields
  if (!editId) {
    return formFields;
  }

  // For PUT (Edit Employee), start with the original record from GET /{id}
  // so any extra required fields are preserved, then apply edited form values
  const payload = Object.assign({}, editingEmployeeRecord || {}, formFields);

  // Include the employee's ID as a number using the exact ID property name from the API
  const idPropertyName = getEmployeeIdPropertyName(editingEmployeeRecord);
  payload[idPropertyName] = Number(editId);

  return payload;
}

/**
 * Resets all fields, validation styles, and dependent dropdowns in the form modal.
 */
function resetEmployeeForm() {
  const form = document.getElementById('employeeForm');
  form.reset();
  document.getElementById('employeeIdInput').value = '';
  editingEmployeeRecord = null;
  clearFormAlert();

  const invalidFields = form.querySelectorAll('.is-invalid');
  for (let i = 0; i < invalidFields.length; i++) {
    invalidFields[i].classList.remove('is-invalid');
  }

  const designationSelect = document.getElementById('designationInput');
  designationSelect.innerHTML = '<option value="">Select a department first</option>';
  designationSelect.disabled = true;
}

/* =========================================================
   UI Helper Functions
   ========================================================= */

/**
 * Updates the top-bar live API connection status pill.
 */
function setApiStatus(state, label) {
  const dot = document.getElementById('apiStatusDot');
  const text = document.getElementById('apiStatusText');

  dot.classList.remove('status-dot-online', 'status-dot-connecting', 'status-dot-offline');

  if (state === 'online') {
    dot.classList.add('status-dot-online');
  } else if (state === 'offline') {
    dot.classList.add('status-dot-offline');
  } else {
    dot.classList.add('status-dot-connecting');
  }

  text.textContent = label;
}

/**
 * Toggles the loading spinner inside the employee table card.
 */
function setTableLoading(isLoading) {
  const loadingEl = document.getElementById('tableLoading');
  const tableWrapper = document.getElementById('tableWrapper');
  const emptyState = document.getElementById('tableEmptyState');

  if (isLoading) {
    loadingEl.classList.remove('d-none');
    tableWrapper.classList.add('d-none');
    emptyState.classList.add('d-none');
  } else {
    loadingEl.classList.add('d-none');
  }
}

/**
 * Toggles the loading spinner on the Add/Edit modal's Save button.
 */
function setSaveButtonLoading(isLoading) {
  const saveBtn = document.getElementById('saveEmployeeBtn');
  const spinner = document.getElementById('saveBtnSpinner');

  saveBtn.disabled = isLoading;
  if (isLoading) {
    spinner.classList.remove('d-none');
  } else {
    spinner.classList.add('d-none');
  }
}

/**
 * Displays a dismissible Bootstrap alert at the top of the page.
 * Success alerts auto-dismiss after 4 seconds.
 */
function showAlert(message, type) {
  const container = document.getElementById('alertContainer');
  const iconClass = type === 'success' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill';

  const alertDiv = document.createElement('div');
  alertDiv.className = `alert alert-${type} alert-dismissible fade show d-flex align-items-center gap-2 shadow-sm`;
  alertDiv.setAttribute('role', 'alert');
  alertDiv.innerHTML = `
    <i class="bi ${iconClass}"></i>
    <span>${escapeHtml(message)}</span>
    <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
  `;

  container.innerHTML = '';
  container.appendChild(alertDiv);

  if (type === 'success') {
    setTimeout(function () {
      if (alertDiv.parentNode) {
        const bsAlert = bootstrap.Alert.getOrCreateInstance(alertDiv);
        bsAlert.close();
      }
    }, 4000);
  }
}

/**
 * Displays an error alert inside the Add/Edit modal.
 */
function showFormAlert(message, type) {
  const container = document.getElementById('formAlertContainer');
  container.innerHTML = `
    <div class="alert alert-${type} d-flex align-items-center gap-2 py-2 mb-0" role="alert">
      <i class="bi bi-exclamation-triangle-fill"></i>
      <span class="small">${escapeHtml(message)}</span>
    </div>
  `;
}

/**
 * Clears any alert inside the Add/Edit modal.
 */
function clearFormAlert() {
  document.getElementById('formAlertContainer').innerHTML = '';
}

/**
 * Returns the employee ID regardless of whether the API field is employeeId or id.
 */
function getEmployeeId(employee) {
  if (employee && employee.employeeId !== undefined && employee.employeeId !== null) {
    return employee.employeeId;
  }
  return employee ? employee.id : null;
}

/**
 * Detects the exact ID property name used by the API ('employeeId' or 'id').
 */
function getEmployeeIdPropertyName(employee) {
  if (employee && 'employeeId' in employee) {
    return 'employeeId';
  }
  if (employee && 'id' in employee) {
    return 'id';
  }
  if (allEmployees.length > 0 && 'id' in allEmployees[0] && !('employeeId' in allEmployees[0])) {
    return 'id';
  }
  return 'employeeId';
}

/**
 * Resolves a department name from the employee object or the cached departments list.
 */
function getDepartmentName(employee) {
  if (employee.departmentName) {
    return employee.departmentName;
  }
  if (employee.deptName) {
    return employee.deptName;
  }
  const empDeptId = employee.departmentId ?? employee.deptId;
  if (empDeptId !== undefined && empDeptId !== null && empDeptId !== '') {
    for (let i = 0; i < allDepartments.length; i++) {
      const deptId = allDepartments[i].departmentId ?? allDepartments[i].deptId ?? allDepartments[i].id;
      if (String(deptId) === String(empDeptId)) {
        return allDepartments[i].departmentName || allDepartments[i].deptName;
      }
    }
  }
  return 'Unassigned';
}

/**
 * Extracts up to 2 uppercase initials from a full name for the avatar circle.
 */
function getInitials(fullName) {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0 || parts[0] === '') {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0].substring(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Returns a styled badge HTML string for Permanent, Contract, or Part-time.
 */
function buildEmployeeTypeBadge(employeeType) {
  if (!employeeType) {
    return '<span class="type-badge type-badge-default">Unspecified</span>';
  }

  const normalized = employeeType.toLowerCase();
  let badgeClass = 'type-badge-default';

  if (normalized === 'permanent') {
    badgeClass = 'type-badge-permanent';
  } else if (normalized === 'contract') {
    badgeClass = 'type-badge-contract';
  } else if (normalized === 'part-time') {
    badgeClass = 'type-badge-parttime';
  }

  return `<span class="type-badge ${badgeClass}">${escapeHtml(employeeType)}</span>`;
}

/**
 * Formats a numeric salary as USD currency (e.g., $75,000).
 */
function formatCurrency(amount) {
  if (amount === null || amount === undefined || amount === '') {
    return '—';
  }
  const numeric = Number(amount);
  if (Number.isNaN(numeric)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
  }).format(numeric);
}

/**
 * Formats an ISO date string into a readable date (e.g., Nov 25, 2026).
 */
function formatDate(dateString) {
  if (!dateString) {
    return '—';
  }
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

/**
 * Converts an ISO date string into YYYY-MM-DD for <input type="date">.
 */
function toDateInputValue(dateString) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toISOString().split('T')[0];
}

/**
 * Escapes special HTML characters to prevent XSS when inserting text into HTML.
 */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
