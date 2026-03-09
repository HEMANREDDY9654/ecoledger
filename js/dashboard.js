import { supabase } from './supabase-config.js';

const walletBalance = document.getElementById('wallet-balance');
const totalPlastic = document.getElementById('total-plastic');
const userDisplayName = document.getElementById('user-display-name');
const withdrawBtn = document.getElementById('withdraw-btn');
const scheduleForm = document.getElementById('schedule-form');
const activityList = document.getElementById('activity-list');
const logoutBtn = document.getElementById('logout-btn');

let currentUser = null;
let selectedTypes = [];

// Check auth state
document.addEventListener("DOMContentLoaded", async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        localStorage.removeItem('currentUser');
        window.location.href = 'index.html';
        return;
    }

    // Try fetching profile with retries (trigger may still be running)
    let profile = null;
    for (let attempt = 0; attempt < 3; attempt++) {
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();

        if (data && !error) {
            profile = data;
            break;
        }
        // Wait before retrying
        await new Promise(r => setTimeout(r, 800));
    }

    // Fallback to localStorage cache if DB fetch fails
    if (!profile) {
        const cached = JSON.parse(localStorage.getItem('currentUser'));
        if (cached && cached.id === session.user.id && cached.role === 'household') {
            profile = cached;
        } else {
            // Only redirect if we truly have no data — sign out to break the loop
            await supabase.auth.signOut();
            localStorage.removeItem('currentUser');
            window.location.href = 'index.html';
            return;
        }
    }

    if (profile.role !== 'household') {
        window.location.href = profile.role === 'collector' ? 'collector.html' : 'index.html';
        return;
    }

    currentUser = profile;
    localStorage.setItem('currentUser', JSON.stringify(currentUser));
    loadUserData();
    loadActivity();
});

// Type selector logic
document.querySelectorAll('.type-card').forEach(card => {
    card.addEventListener('click', () => {
        card.classList.toggle('selected');
        const type = card.dataset.type;
        if (selectedTypes.includes(type)) {
            selectedTypes = selectedTypes.filter(t => t !== type);
        } else {
            selectedTypes.push(type);
        }
    });
});

function loadUserData() {
    if (userDisplayName) userDisplayName.textContent = currentUser.name || "Household";
    if (walletBalance) walletBalance.textContent = currentUser.wallet_balance ? Number(currentUser.wallet_balance).toFixed(2) : "0.00";
    if (totalPlastic) totalPlastic.textContent = currentUser.total_recycled ? Number(currentUser.total_recycled).toFixed(1) : "0";

    if (withdrawBtn && Number(currentUser.wallet_balance) >= 500) {
        withdrawBtn.disabled = false;
    }
}

async function loadActivity() {
    const { data: userCollections, error } = await supabase
        .from('collections')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false });

    if (error) {
        console.error("Error loading activity:", error);
        return;
    }

    if (activityList) {
        activityList.innerHTML = '';
        if (!userCollections || userCollections.length === 0) {
            activityList.innerHTML = `<li class="history-item">
                <div><strong>No history yet</strong><p style="font-size:0.875rem;color:var(--text-muted);margin-top:0.25rem;">Schedule a pickup to start earning.</p></div>
            </li>`;
            return;
        }
    }

    let weekTotal = 0;
    let monthTotal = 0;
    let yearTotal = 0;

    const now = new Date();
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    (userCollections || []).forEach((data) => {
        const reqDate = new Date(data.pickup_date || data.created_at);
        const weight = data.actual_weight || data.estimated_weight || 0;

        if (data.status === 'completed') {
            if (reqDate >= startOfWeek) weekTotal += Number(weight);
            if (reqDate >= startOfMonth) monthTotal += Number(weight);
            if (reqDate >= startOfYear) yearTotal += Number(weight);
        }

        if (activityList) {
            const li = document.createElement('li');
            li.className = 'history-item';
            const statusClass = data.status === 'completed' ? 'completed' : 'pending';
            const dateStr = reqDate.toLocaleDateString();

            li.innerHTML = `
                <div>
                    <strong>${dateStr}</strong>
                    <p style="font-size: 0.875rem; color: var(--text-muted); margin-top: 0.25rem;">Types: ${(data.types || []).join(', ')}</p>
                    ${data.status === 'completed' ? `<p style="font-size: 0.8rem; color: var(--primary); margin-top: 0.2rem;">Processed: ₹${Number(data.payout).toFixed(2)}</p>` : ''}
                </div>
                <span class="status ${statusClass}">${data.status.toUpperCase()}</span>
            `;
            activityList.appendChild(li);
        }
    });

    const statWeek = document.getElementById('stat-week');
    const statMonth = document.getElementById('stat-month');
    const statYear = document.getElementById('stat-year');

    if (statWeek) statWeek.innerHTML = `${weekTotal.toFixed(2)} <span style="font-size: 1rem; font-weight: normal; color: var(--text-muted);">kg</span>`;
    if (statMonth) statMonth.innerHTML = `${monthTotal.toFixed(2)} <span style="font-size: 1rem; font-weight: normal; color: var(--text-muted);">kg</span>`;
    if (statYear) statYear.innerHTML = `${yearTotal.toFixed(2)} <span style="font-size: 1rem; font-weight: normal; color: var(--text-muted);">kg</span>`;
}

if (scheduleForm) {
    scheduleForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const weightStr = document.getElementById('estimated-weight').value;
        const unit = document.getElementById('weight-unit').value;
        const address = document.getElementById('pickup-address').value.trim();
        const date = document.getElementById('pickup-date').value;

        let weightInKg = parseFloat(weightStr);
        if (unit === 'g') {
            weightInKg = weightInKg / 1000;
        }

        if (selectedTypes.length === 0) {
            alert("Please select at least one plastic type.");
            return;
        }

        try {
            const { error } = await supabase
                .from('collections')
                .insert({
                    user_id: currentUser.id,
                    user_name: currentUser.name,
                    user_email: currentUser.email,
                    user_address: address,
                    estimated_weight: weightInKg,
                    pickup_date: date,
                    types: selectedTypes,
                    status: 'pending'
                });

            if (error) throw error;

            alert("Pickup scheduled successfully!");
            scheduleForm.reset();
            document.querySelectorAll('.type-card').forEach(c => c.classList.remove('selected'));
            selectedTypes = [];
            loadActivity();
        } catch (error) {
            console.error("Error scheduling pickup", error);
            alert("Failed to schedule pickup.");
        }
    });
}

if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        await supabase.auth.signOut();
        localStorage.removeItem('currentUser');
        window.location.href = 'index.html';
    });
}
