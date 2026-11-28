let employees = [];
let departments = [];
let editingEmployee = null;
let deleteId = null;
let viewId = null;

let formModal;
let viewModal;
let deleteModal;

document.addEventListener('DOMContentLoaded', async function () {
  formModal = new bootstrap.Modal(document.getElementById('employeeFormModal'));
  viewModal = new bootstrap.Modal(document.getElementById('viewEmployeeModal'));
  deleteModal = new bootstrap.Modal(document.getElementById('deleteConfirmModal'));

  document.getElementById('addEmployeeBtn').addEventListener('click', openAddModal);
  document.getElementById('searchInput').addEventListener('input', filterEmployees);
  document.getElementById('departmentFilter').addEventListener('change', filterEmployees);
  document.getElementById('employeeForm').addEventListener('submit', saveEmployee);
  document.getElementById('confirmDeleteBtn').addEventListener('click', confirmDelete);

  document.getElementById('refreshBtn').addEventListener('click', async function () {
    await loadAllData();
    showMessage('Directory refreshed.', 'success');
  });

  document.getElementById('departmentInput').addEventListener('change', function () {
    loadDesignations(this.value);
  });

  document.getElementById('viewModalEditBtn').addEventListener('click', function () {
    viewModal.hide();
    openEditModal(viewId);
  });

  document.getElementById('emptyStateActionBtn').addEventListener('click', function () {
    const search = document.getElementById('searchInput').value.trim();
    const dept = document.getElementById('departmentFilter').value;

    if (search !== '' || dept !== '') {
      document.getElementById('searchInput').value = '';
      document.getElementById('departmentFilter').value = '';
      filterEmployees();
    } else {
      openAddModal();
    }
  });

  await loadAllData();
});

async function loadAllData() {
  setStatus('connecting', 'Connecting...');
  await loadDepartments();
  await loadEmployees();
}

async function loadDepartments() {
  try {
    departments = await fetchDepartments();

    const filterDropdown = document.getElementById('departmentFilter');
    const formDropdown = document.getElementById('departmentInput');

    filterDropdown.innerHTML = '<option value="">All Departments</option>';
    formDropdown.innerHTML = '<option value="">Select department</option>';

    for (const dept of departments) {
      const id = dept.departmentId || dept.deptId || dept.id;
      const name = dept.departmentName || dept.deptName || 'Department ' + id;

      filterDropdown.innerHTML += `<option value="${id}">${name}</option>`;
      formDropdown.innerHTML += `<option value="${id}">${name}</option>`;
    }
  } catch (err) {
    setStatus('offline', 'API Offline');
    showMessage('Could not load departments: ' + err.message, 'danger');
  }
}

async function loadDesignations(deptId, selectedId) {
  const dropdown = document.getElementById('designationInput');

  if (!deptId) {
    dropdown.innerHTML = '<option value="">Select a department first</option>';
    dropdown.disabled = true;
    return;
  }

  dropdown.innerHTML = '<option value="">Loading...</option>';
  dropdown.disabled = true;

  try {
    const list = await fetchDesignationsByDeptId(deptId);
    dropdown.innerHTML = '<option value="">Select designation</option>';

    for (const item of list) {
      dropdown.innerHTML += `<option value="${item.designationId}">${item.designationName}</option>`;
    }

    dropdown.disabled = false;
    if (selectedId) {
      dropdown.value = selectedId;
    }
  } catch (err) {
    dropdown.innerHTML = '<option value="">Failed to load</option>';
    showFormError('Could not load designations: ' + err.message);
  }
}

async function loadEmployees() {
  document.getElementById('tableLoading').classList.remove('d-none');
  document.getElementById('tableWrapper').classList.add('d-none');
  document.getElementById('tableEmptyState').classList.add('d-none');

  try {
    employees = await fetchEmployees();
    setStatus('online', 'API Connected');
    updateStats();
    filterEmployees();
  } catch (err) {
    setStatus('offline', 'API Offline');
    employees = [];
    updateStats();
    showEmployees([]);
    showMessage('Could not load employees: ' + err.message, 'danger');
  } finally {
    document.getElementById('tableLoading').classList.add('d-none');
  }
}

function filterEmployees() {
  const search = document.getElementById('searchInput').value.trim().toLowerCase();
  const deptSelect = document.getElementById('departmentFilter');
  const selectedDeptId = deptSelect.value;
  const selectedDeptName = deptSelect.options[deptSelect.selectedIndex].text.trim().toLowerCase();

  const result = [];

  for (const emp of employees) {
    const name = (emp.fullName || '').toLowerCase();
    const email = (emp.email || '').toLowerCase();
    const matchSearch = search === '' || name.includes(search) || email.includes(search);

    let matchDept = true;
    if (selectedDeptId !== '') {
      const empDeptId = emp.departmentId || emp.deptId || '';
      const empDeptName = (emp.departmentName || emp.deptName || '').trim().toLowerCase();

      const sameId = String(empDeptId) === String(selectedDeptId);
      const sameName = empDeptName !== '' && empDeptName === selectedDeptName;
      matchDept = sameId || sameName;
    }

    if (matchSearch && matchDept) {
      result.push(emp);
    }
  }

  showEmployees(result);
}

function updateStats() {
  let permanent = 0;
  let contract = 0;
  let partTime = 0;
  let totalSalary = 0;
  let salaryCount = 0;

  for (const emp of employees) {
    if (emp.employeeType === 'Permanent') {
      permanent++;
    } else if (emp.employeeType === 'Contract') {
      contract++;
    } else if (emp.employeeType === 'Part-time') {
      partTime++;
    }

    if (emp.salary && Number(emp.salary) > 0) {
      totalSalary += Number(emp.salary);
      salaryCount++;
    }
  }

  document.getElementById('kpiTotalEmployees').textContent = employees.length;
  document.getElementById('kpiDepartments').textContent = departments.length;
  document.getElementById('kpiTypeSplit').textContent = permanent + ' / ' + contract;
  document.getElementById('kpiPartTimeSub').textContent = partTime > 0 ? '+ ' + partTime + ' Part-time' : '';
  document.getElementById('kpiAvgSalary').textContent = salaryCount > 0 ? formatMoney(Math.round(totalSalary / salaryCount)) : '—';
}

function showEmployees(list) {
  const tbody = document.getElementById('employeeTableBody');
  const tableWrapper = document.getElementById('tableWrapper');
  const emptyState = document.getElementById('tableEmptyState');

  document.getElementById('tableResultCount').textContent = 'Showing ' + list.length + ' of ' + employees.length;

  if (list.length === 0) {
    tbody.innerHTML = '';
    tableWrapper.classList.add('d-none');
    emptyState.classList.remove('d-none');

    const hasFilter =
      document.getElementById('searchInput').value.trim() !== '' ||
      document.getElementById('departmentFilter').value !== '';

    if (hasFilter) {
      document.getElementById('emptyStateTitle').textContent = 'No matching employees';
      document.getElementById('emptyStateSubtitle').textContent = 'Try changing your search or department filter.';
      document.getElementById('emptyStateActionBtn').innerHTML = '<i class="bi bi-x-circle me-1"></i>Clear Filters';
    } else {
      document.getElementById('emptyStateTitle').textContent = 'No employees found';
      document.getElementById('emptyStateSubtitle').textContent = 'Add your first employee to get started.';
      document.getElementById('emptyStateActionBtn').innerHTML = '<i class="bi bi-plus-lg me-1"></i>Add Employee';
    }
    return;
  }

  emptyState.classList.add('d-none');
  tableWrapper.classList.remove('d-none');

  let html = '';

  for (const emp of list) {
    const id = emp.employeeId || emp.id;
    const name = emp.fullName || 'Unnamed';
    const email = emp.email || '—';
    const dept = getDeptName(emp);
    const role = emp.designationName || '—';

    html += `
      <tr>
        <td class="ps-4">
          <div class="d-flex align-items-center gap-3">
            <div class="avatar-circle">${getInitials(name)}</div>
            <div>
              <div class="employee-name">${name}</div>
              <div class="employee-email">${email}</div>
            </div>
          </div>
        </td>
        <td>
          <div class="fw-medium">${dept}</div>
          <div class="small text-muted">${role}</div>
        </td>
        <td>${getTypeBadge(emp.employeeType)}</td>
        <td class="fw-medium">${formatMoney(emp.salary)}</td>
        <td class="text-muted">${formatDate(emp.dateOfJoining)}</td>
        <td class="text-end pe-4">
          <div class="d-inline-flex align-items-center gap-1">
            <button type="button" class="action-btn" title="View" onclick="openViewModal(${id})">
              <i class="bi bi-eye"></i>
            </button>
            <button type="button" class="action-btn action-btn-edit" title="Edit" onclick="openEditModal(${id})">
              <i class="bi bi-pencil"></i>
            </button>
            <button type="button" class="action-btn action-btn-delete" title="Delete" onclick="openDeleteModal(${id})">
              <i class="bi bi-trash3"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }

  tbody.innerHTML = html;
}

function openAddModal() {
  resetForm();
  document.getElementById('employeeFormModalLabel').textContent = 'Add Employee';
  document.getElementById('saveBtnLabel').textContent = 'Add Employee';
  formModal.show();
}

async function openEditModal(id) {
  resetForm();
  document.getElementById('employeeFormModalLabel').textContent = 'Edit Employee';
  document.getElementById('saveBtnLabel').textContent = 'Save Changes';
  formModal.show();

  try {
    const emp = await fetchEmployeeById(id);
    editingEmployee = emp;

    document.getElementById('employeeIdInput').value = emp.employeeId || emp.id || id;
    document.getElementById('fullNameInput').value = emp.fullName || '';
    document.getElementById('emailInput').value = emp.email || '';
    document.getElementById('phoneInput').value = emp.phone || '';
    document.getElementById('genderInput').value = emp.gender || '';
    document.getElementById('employeeTypeInput').value = emp.employeeType || '';
    document.getElementById('salaryInput').value = emp.salary || '';

    if (emp.dateOfJoining) {
      document.getElementById('dateOfJoiningInput').value = emp.dateOfJoining.split('T')[0];
    }

    const deptId = emp.departmentId || emp.deptId;
    if (deptId) {
      document.getElementById('departmentInput').value = deptId;
      await loadDesignations(deptId, emp.designationId);
    }
  } catch (err) {
    showFormError('Could not load employee: ' + err.message);
  }
}

async function openViewModal(id) {
  viewId = id;
  document.getElementById('viewModalLoading').classList.remove('d-none');
  document.getElementById('viewModalContent').classList.add('d-none');
  viewModal.show();

  try {
    const emp = await fetchEmployeeById(id);
    const name = emp.fullName || 'Unnamed';

    document.getElementById('viewAvatar').textContent = getInitials(name);
    document.getElementById('viewFullName').textContent = name;
    document.getElementById('viewEmail').textContent = emp.email || '—';
    document.getElementById('viewTypeBadge').innerHTML = getTypeBadge(emp.employeeType);
    document.getElementById('viewDepartment').textContent = getDeptName(emp);
    document.getElementById('viewDesignation').textContent = emp.designationName || '—';
    document.getElementById('viewPhone').textContent = emp.phone || '—';
    document.getElementById('viewGender').textContent = emp.gender || '—';
    document.getElementById('viewSalary').textContent = formatMoney(emp.salary);
    document.getElementById('viewDateOfJoining').textContent = formatDate(emp.dateOfJoining);

    document.getElementById('viewModalLoading').classList.add('d-none');
    document.getElementById('viewModalContent').classList.remove('d-none');
  } catch (err) {
    viewModal.hide();
    showMessage('Could not load employee details: ' + err.message, 'danger');
  }
}

function openDeleteModal(id) {
  deleteId = id;
  let empName = 'this employee';

  for (const emp of employees) {
    if (String(emp.employeeId || emp.id) === String(id)) {
      empName = emp.fullName || empName;
      break;
    }
  }

  document.getElementById('deleteEmployeeName').textContent = empName;
  deleteModal.show();
}

async function saveEmployee(event) {
  event.preventDefault();
  document.getElementById('formAlertContainer').innerHTML = '';

  if (!checkForm()) {
    return;
  }

  const editId = document.getElementById('employeeIdInput').value;
  const dateVal = document.getElementById('dateOfJoiningInput').value;
  const deptVal = document.getElementById('departmentInput').value;
  const desigVal = document.getElementById('designationInput').value;
  const salaryVal = document.getElementById('salaryInput').value;

  const formData = {
    fullName: document.getElementById('fullNameInput').value.trim(),
    email: document.getElementById('emailInput').value.trim(),
    phone: document.getElementById('phoneInput').value.trim() || null,
    gender: document.getElementById('genderInput').value || null,
    dateOfJoining: dateVal ? dateVal + 'T00:00:00' : null,
    departmentId: deptVal ? Number(deptVal) : null,
    designationId: desigVal ? Number(desigVal) : null,
    employeeType: document.getElementById('employeeTypeInput').value || null,
    salary: salaryVal ? Number(salaryVal) : null
  };

  const saveBtn = document.getElementById('saveEmployeeBtn');
  const spinner = document.getElementById('saveBtnSpinner');
  saveBtn.disabled = true;
  spinner.classList.remove('d-none');

  try {
    if (editId === '') {
      await createEmployee(formData);
      formModal.hide();
      showMessage('Employee added successfully.', 'success');
    } else {
      const payload = Object.assign({}, editingEmployee || {}, formData);
      if (editingEmployee && 'id' in editingEmployee && !('employeeId' in editingEmployee)) {
        payload.id = Number(editId);
      } else {
        payload.employeeId = Number(editId);
      }

      await updateEmployee(editId, payload);
      formModal.hide();
      showMessage('Employee updated successfully.', 'success');
    }

    await loadEmployees();
  } catch (err) {
    showFormError(err.message);
  } finally {
    saveBtn.disabled = false;
    spinner.classList.add('d-none');
  }
}

async function confirmDelete() {
  const btn = document.getElementById('confirmDeleteBtn');
  const spinner = document.getElementById('deleteBtnSpinner');
  btn.disabled = true;
  spinner.classList.remove('d-none');

  try {
    await deleteEmployee(deleteId);
    deleteModal.hide();
    showMessage('Employee deleted successfully.', 'success');
    await loadEmployees();
  } catch (err) {
    deleteModal.hide();
    showMessage('Delete failed: ' + err.message, 'danger');
  } finally {
    btn.disabled = false;
    spinner.classList.add('d-none');
  }
}

function checkForm() {
  let valid = true;

  const nameInput = document.getElementById('fullNameInput');
  const emailInput = document.getElementById('emailInput');
  const phoneInput = document.getElementById('phoneInput');
  const salaryInput = document.getElementById('salaryInput');

  nameInput.classList.remove('is-invalid');
  emailInput.classList.remove('is-invalid');
  phoneInput.classList.remove('is-invalid');
  salaryInput.classList.remove('is-invalid');

  if (nameInput.value.trim() === '' || nameInput.value.trim().length > 150) {
    nameInput.classList.add('is-invalid');
    valid = false;
  }

  if (!emailInput.value.includes('@') || !emailInput.value.includes('.')) {
    emailInput.classList.add('is-invalid');
    valid = false;
  }

  const phone = phoneInput.value.trim();
  if (phone !== '' && (phone.length !== 10 || isNaN(phone))) {
    phoneInput.classList.add('is-invalid');
    valid = false;
  }

  if (salaryInput.value !== '' && Number(salaryInput.value) < 0) {
    salaryInput.classList.add('is-invalid');
    valid = false;
  }

  return valid;
}

function resetForm() {
  document.getElementById('employeeForm').reset();
  document.getElementById('employeeIdInput').value = '';
  document.getElementById('formAlertContainer').innerHTML = '';
  editingEmployee = null;

  const invalid = document.querySelectorAll('#employeeForm .is-invalid');
  for (const field of invalid) {
    field.classList.remove('is-invalid');
  }

  const desig = document.getElementById('designationInput');
  desig.innerHTML = '<option value="">Select a department first</option>';
  desig.disabled = true;
}

function setStatus(type, text) {
  const dot = document.getElementById('apiStatusDot');
  dot.className = 'status-dot status-dot-' + type;
  document.getElementById('apiStatusText').textContent = text;
}

function showMessage(text, type) {
  const box = document.getElementById('alertContainer');
  box.innerHTML = `
    <div class="alert alert-${type} alert-dismissible fade show shadow-sm" role="alert">
      ${text}
      <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    </div>
  `;

  if (type === 'success') {
    setTimeout(function () {
      box.innerHTML = '';
    }, 3500);
  }
}

function showFormError(text) {
  document.getElementById('formAlertContainer').innerHTML = `
    <div class="alert alert-danger py-2 mb-0 small" role="alert">${text}</div>
  `;
}

function getDeptName(emp) {
  if (emp.departmentName) {
    return emp.departmentName;
  }
  const empDeptId = emp.departmentId || emp.deptId;
  for (const dept of departments) {
    const id = dept.departmentId || dept.deptId || dept.id;
    if (String(id) === String(empDeptId)) {
      return dept.departmentName || dept.deptName;
    }
  }
  return 'Unassigned';
}

function getInitials(name) {
  const words = name.trim().split(' ');
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return name.substring(0, 2).toUpperCase();
}

function getTypeBadge(type) {
  if (type === 'Permanent') {
    return '<span class="type-badge type-badge-permanent">Permanent</span>';
  }
  if (type === 'Contract') {
    return '<span class="type-badge type-badge-contract">Contract</span>';
  }
  if (type === 'Part-time') {
    return '<span class="type-badge type-badge-parttime">Part-time</span>';
  }
  return '<span class="type-badge type-badge-default">Unspecified</span>';
}

function formatMoney(amount) {
  if (!amount) {
    return '—';
  }
  return '$' + Number(amount).toLocaleString();
}

function formatDate(dateStr) {
  if (!dateStr) {
    return '—';
  }
  return new Date(dateStr).toLocaleDateString();
}
