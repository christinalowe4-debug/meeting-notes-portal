// Supabase Configuration
const SUPABASE_URL = 'https://gbxsraylrtbrmnhzljln.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdieHNyYXlscnRicm1uaHpsamxuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODE4NzAsImV4cCI6MjEwMTM1Nzg3MH0.OeAJvtioE3KIvb7nIx1wixyBIudCAEfOdcuhOGiAdzs';

let db;
try {
    db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
} catch (err) {
    console.error('Failed to initialize Supabase:', err);
    db = null;
}

document.addEventListener('DOMContentLoaded', () => {
    const searchInput = document.getElementById('search-input');
    const filterCustomer = document.getElementById('filter-customer');
    const filterManager = document.getElementById('filter-manager');
    const filterIndustry = document.getElementById('filter-industry');
    const filterDateFrom = document.getElementById('filter-date-from');
    const filterDateTo = document.getElementById('filter-date-to');
    const clearFiltersBtn = document.getElementById('clear-filters');
    const addMeetingBtn = document.getElementById('add-meeting-btn');
    const meetingsBody = document.getElementById('meetings-body');
    const meetingCount = document.getElementById('meeting-count');
    const noResults = document.getElementById('no-results');
    const meetingModal = document.getElementById('meeting-modal');
    const modalTitle = document.getElementById('modal-title');
    const meetingForm = document.getElementById('meeting-form');
    const modalClose = document.getElementById('modal-close');
    const modalCancel = document.getElementById('modal-cancel');
    const deleteModal = document.getElementById('delete-modal');
    const deleteCancel = document.getElementById('delete-cancel');
    const deleteConfirm = document.getElementById('delete-confirm');

    let meetings = [];
    let currentSort = { field: 'date', direction: 'desc' };
    let deleteTargetId = null;

    // --- Supabase Data Operations ---
    async function loadMeetings() {
        if (!db) {
            console.warn('Supabase not available, using localStorage');
            const stored = localStorage.getItem('meetingNotes');
            if (stored) { try { meetings = JSON.parse(stored); } catch (e) { meetings = []; } }
            render();
            return;
        }

        try {
            const { data, error } = await db
                .from('meetings')
                .select('*')
                .order('date', { ascending: false });

            if (error) throw error;

            meetings = (data || []).map(row => ({
                id: row.id,
                date: row.date,
                customer: row.customer,
                manager: row.manager,
                industry: row.industry || '',
                subject: row.subject,
                attendees: row.attendees || '',
                notes: row.notes || '',
                actions: row.actions || '',
                nextSteps: row.next_steps || ''
            }));
        } catch (err) {
            console.error('Error loading meetings:', err);
            const stored = localStorage.getItem('meetingNotes');
            if (stored) { try { meetings = JSON.parse(stored); } catch (e) { meetings = []; } }
        }
        render();
    }

    async function saveMeeting(meeting) {
        // Always save to localStorage as backup
        localStorage.setItem('meetingNotes', JSON.stringify(meetings));

        if (!db) return;

        const row = {
            id: meeting.id,
            date: meeting.date,
            customer: meeting.customer,
            manager: meeting.manager,
            industry: meeting.industry || null,
            subject: meeting.subject,
            attendees: meeting.attendees || null,
            notes: meeting.notes || null,
            actions: meeting.actions || null,
            next_steps: meeting.nextSteps || null
        };

        try {
            const { error } = await db
                .from('meetings')
                .upsert(row, { onConflict: 'id' });

            if (error) throw error;
        } catch (err) {
            console.error('Error saving meeting:', err);
            alert('Error saving to cloud database. Data saved locally as backup.');
        }
    }

    async function deleteMeeting(id) {
        localStorage.setItem('meetingNotes', JSON.stringify(meetings));

        if (!db) return;

        try {
            const { error } = await db
                .from('meetings')
                .delete()
                .eq('id', id);

            if (error) throw error;
        } catch (err) {
            console.error('Error deleting meeting:', err);
            alert('Error deleting from cloud database.');
        }
    }

    // --- Rendering ---
    function render() {
        const filtered = getFilteredMeetings();
        const sorted = sortMeetings(filtered);
        renderTable(sorted);
        updateFilters();
        meetingCount.textContent = sorted.length + ' meeting' + (sorted.length !== 1 ? 's' : '') +
            (sorted.length !== meetings.length ? ' (filtered from ' + meetings.length + ')' : '');
        noResults.classList.toggle('hidden', sorted.length > 0);
    }

    function renderTable(data) {
        meetingsBody.innerHTML = '';
        data.forEach(meeting => {
            const row = document.createElement('tr');
            row.className = 'meeting-row';
            row.dataset.id = meeting.id;
            row.innerHTML =
                '<td class="col-expand"><span class="expand-icon">&#9654;</span></td>' +
                '<td>' + formatDate(meeting.date) + '</td>' +
                '<td>' + esc(meeting.customer) + '</td>' +
                '<td>' + esc(meeting.manager) + '</td>' +
                '<td>' + esc(meeting.industry || '-') + '</td>' +
                '<td>' + esc(meeting.subject) + '</td>' +
                '<td class="col-actions">' +
                    '<button class="btn-icon edit" title="Edit" data-id="' + meeting.id + '">&#9998;</button> ' +
                    '<button class="btn-icon delete" title="Delete" data-id="' + meeting.id + '">&#128465;</button>' +
                '</td>';
            meetingsBody.appendChild(row);

            const detailRow = document.createElement('tr');
            detailRow.className = 'detail-row';
            detailRow.dataset.id = meeting.id;
            detailRow.innerHTML = '<td colspan="7">' + buildDetailContent(meeting) + '</td>';
            meetingsBody.appendChild(detailRow);

            row.addEventListener('click', (e) => {
                if (e.target.closest('.btn-icon')) return;
                toggleExpand(meeting.id);
            });
        });

        meetingsBody.querySelectorAll('.btn-icon.edit').forEach(btn => {
            btn.addEventListener('click', (e) => { e.stopPropagation(); openEditModal(btn.dataset.id); });
        });
        meetingsBody.querySelectorAll('.btn-icon.delete').forEach(btn => {
            btn.addEventListener('click', (e) => { e.stopPropagation(); openDeleteModal(btn.dataset.id); });
        });
    }

    function buildDetailContent(meeting) {
        let html = '<div class="detail-content"><div class="detail-grid"><div>';
        if (meeting.attendees) html += '<div class="detail-section"><h4>Attendees</h4><p>' + esc(meeting.attendees) + '</p></div>';
        if (meeting.notes) html += '<div class="detail-section"><h4>Meeting Notes</h4><p>' + esc(meeting.notes).replace(/\n/g, '<br>') + '</p></div>';
        html += '</div><div>';
        if (meeting.actions) {
            const items = meeting.actions.split('\n').filter(a => a.trim());
            html += '<div class="detail-section"><h4>Action Items</h4><ul>';
            items.forEach(item => { html += '<li>' + esc(item.trim()) + '</li>'; });
            html += '</ul></div>';
        }
        if (meeting.nextSteps) html += '<div class="detail-section"><h4>Next Steps</h4><p>' + esc(meeting.nextSteps) + '</p></div>';
        html += '</div></div></div>';
        return html;
    }

    function toggleExpand(id) {
        const row = meetingsBody.querySelector('tr.meeting-row[data-id="' + id + '"]');
        const detail = meetingsBody.querySelector('tr.detail-row[data-id="' + id + '"]');
        if (row && detail) {
            const isExpanded = row.classList.contains('expanded');
            meetingsBody.querySelectorAll('tr.meeting-row.expanded').forEach(r => r.classList.remove('expanded'));
            meetingsBody.querySelectorAll('tr.detail-row.visible').forEach(r => r.classList.remove('visible'));
            if (!isExpanded) { row.classList.add('expanded'); detail.classList.add('visible'); }
        }
    }

    // --- Filtering ---
    function getFilteredMeetings() {
        const search = searchInput.value.toLowerCase().trim();
        const customer = filterCustomer.value;
        const manager = filterManager.value;
        const industry = filterIndustry.value;
        const dateFrom = filterDateFrom.value;
        const dateTo = filterDateTo.value;
        return meetings.filter(m => {
            if (customer && m.customer !== customer) return false;
            if (manager && m.manager !== manager) return false;
            if (industry && m.industry !== industry) return false;
            if (dateFrom && m.date < dateFrom) return false;
            if (dateTo && m.date > dateTo) return false;
            if (search) {
                const searchable = [m.customer, m.manager, m.industry, m.subject, m.notes, m.attendees, m.actions, m.nextSteps]
                    .filter(Boolean).join(' ').toLowerCase();
                if (!searchable.includes(search)) return false;
            }
            return true;
        });
    }

    function updateFilters() {
        const customers = [...new Set(meetings.map(m => m.customer).filter(Boolean))].sort();
        const managers = [...new Set(meetings.map(m => m.manager).filter(Boolean))].sort();
        const industries = [...new Set(meetings.map(m => m.industry).filter(Boolean))].sort();
        updateSelect(filterCustomer, customers, 'All Customers');
        updateSelect(filterManager, managers, 'All Account Managers');
        updateSelect(filterIndustry, industries, 'All Industries');
    }

    function updateSelect(select, options, defaultLabel) {
        const current = select.value;
        select.innerHTML = '<option value="">' + defaultLabel + '</option>';
        options.forEach(opt => {
            select.innerHTML += '<option value="' + esc(opt) + '"' + (opt === current ? ' selected' : '') + '>' + esc(opt) + '</option>';
        });
    }

    // --- Sorting ---
    function sortMeetings(data) {
        const { field, direction } = currentSort;
        return [...data].sort((a, b) => {
            let valA = a[field] || '', valB = b[field] || '';
            if (field === 'date') { valA = valA || '0000-00-00'; valB = valB || '0000-00-00'; }
            else { valA = valA.toLowerCase(); valB = valB.toLowerCase(); }
            if (valA < valB) return direction === 'asc' ? -1 : 1;
            if (valA > valB) return direction === 'asc' ? 1 : -1;
            return 0;
        });
    }

    // --- Modal Handling ---
    function openAddModal() {
        modalTitle.textContent = 'Add New Meeting';
        meetingForm.reset();
        document.getElementById('meeting-id').value = '';
        document.getElementById('meeting-date').value = new Date().toISOString().slice(0, 10);
        meetingModal.classList.remove('hidden');
    }

    function openEditModal(id) {
        const meeting = meetings.find(m => m.id === id);
        if (!meeting) return;
        modalTitle.textContent = 'Edit Meeting';
        document.getElementById('meeting-id').value = meeting.id;
        document.getElementById('meeting-date').value = meeting.date;
        document.getElementById('meeting-customer').value = meeting.customer;
        document.getElementById('meeting-manager').value = meeting.manager;
        document.getElementById('meeting-industry').value = meeting.industry || '';
        document.getElementById('meeting-subject').value = meeting.subject;
        document.getElementById('meeting-attendees').value = meeting.attendees || '';
        document.getElementById('meeting-notes').value = meeting.notes || '';
        document.getElementById('meeting-actions').value = meeting.actions || '';
        document.getElementById('meeting-next-steps').value = meeting.nextSteps || '';
        meetingModal.classList.remove('hidden');
    }

    function closeModal() { meetingModal.classList.add('hidden'); }
    function openDeleteModal(id) { deleteTargetId = id; deleteModal.classList.remove('hidden'); }
    function closeDeleteModal() { deleteTargetId = null; deleteModal.classList.add('hidden'); }

    // --- Form Submit ---
    meetingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = document.getElementById('meeting-id').value;
        const data = {
            id: id || generateId(),
            date: document.getElementById('meeting-date').value,
            customer: document.getElementById('meeting-customer').value.trim(),
            manager: document.getElementById('meeting-manager').value.trim(),
            industry: document.getElementById('meeting-industry').value.trim(),
            subject: document.getElementById('meeting-subject').value.trim(),
            attendees: document.getElementById('meeting-attendees').value.trim(),
            notes: document.getElementById('meeting-notes').value.trim(),
            actions: document.getElementById('meeting-actions').value.trim(),
            nextSteps: document.getElementById('meeting-next-steps').value.trim()
        };

        if (id) {
            const idx = meetings.findIndex(m => m.id === id);
            if (idx !== -1) meetings[idx] = data;
        } else {
            meetings.push(data);
        }

        await saveMeeting(data);
        closeModal();
        render();
    });

    // --- Delete ---
    deleteConfirm.addEventListener('click', async () => {
        if (deleteTargetId) {
            meetings = meetings.filter(m => m.id !== deleteTargetId);
            await deleteMeeting(deleteTargetId);
            render();
        }
        closeDeleteModal();
    });

    // --- Event Listeners ---
    addMeetingBtn.addEventListener('click', openAddModal);
    modalClose.addEventListener('click', closeModal);
    modalCancel.addEventListener('click', closeModal);
    deleteCancel.addEventListener('click', closeDeleteModal);
    searchInput.addEventListener('input', render);
    filterCustomer.addEventListener('change', render);
    filterManager.addEventListener('change', render);
    filterIndustry.addEventListener('change', render);
    filterDateFrom.addEventListener('change', render);
    filterDateTo.addEventListener('change', render);

    clearFiltersBtn.addEventListener('click', () => {
        searchInput.value = ''; filterCustomer.value = ''; filterManager.value = '';
        filterIndustry.value = ''; filterDateFrom.value = ''; filterDateTo.value = '';
        render();
    });

    document.querySelectorAll('th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const field = th.dataset.sort;
            if (currentSort.field === field) { currentSort.direction = currentSort.direction === 'asc' ? 'desc' : 'asc'; }
            else { currentSort = { field, direction: 'asc' }; }
            document.querySelectorAll('th.sortable').forEach(t => t.classList.remove('asc', 'desc'));
            th.classList.add(currentSort.direction);
            render();
        });
    });

    meetingModal.addEventListener('click', (e) => { if (e.target === meetingModal) closeModal(); });
    deleteModal.addEventListener('click', (e) => { if (e.target === deleteModal) closeDeleteModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeModal(); closeDeleteModal(); } });

    // --- Utilities ---
    function generateId() { return Date.now().toString(36) + Math.random().toString(36).substr(2, 9); }
    function formatDate(dateStr) {
        if (!dateStr) return '-';
        const d = new Date(dateStr + 'T00:00:00');
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    function esc(text) { const d = document.createElement('div'); d.textContent = text; return d.innerHTML; }

    // --- Init ---
    loadMeetings();
});
