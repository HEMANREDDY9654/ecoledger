import { supabase } from './supabase-config.js';

// ============================================
// Community Dashboard Logic
// ============================================

document.addEventListener('DOMContentLoaded', async () => {
    // Auth guard — redirect if not logged in or not a community role
    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
        window.location.href = 'index.html';
        return;
    }

    let currentUser = JSON.parse(localStorage.getItem('currentUser'));

    if (!currentUser || currentUser.id !== session.user.id) {
        const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();

        if (!profile || profile.role !== 'community') {
            window.location.href = 'index.html';
            return;
        }

        currentUser = profile;
        localStorage.setItem('currentUser', JSON.stringify(currentUser));
    }

    if (currentUser.role !== 'community') {
        window.location.href = 'index.html';
        return;
    }

    // Populate UI
    const communityName = currentUser.community_name || currentUser.name || 'Community';
    const nameDisplay = document.getElementById('community-name-display');
    const welcomeName = document.getElementById('community-welcome-name');
    const residentCount = document.getElementById('resident-count');

    if (nameDisplay) nameDisplay.textContent = communityName;
    if (welcomeName) welcomeName.textContent = communityName;
    if (residentCount) residentCount.textContent = currentUser.resident_count || 0;

    // Load stats
    const totalCollected = document.getElementById('community-total-collected');
    const thisMonth = document.getElementById('community-this-month');
    const totalEarnings = document.getElementById('community-earnings');

    if (totalCollected) {
        totalCollected.innerHTML = `${parseFloat(currentUser.total_recycled || 0).toFixed(1)} <span>kg</span>`;
    }

    // Calculate this month's collections
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const { data: monthlyCollections } = await supabase
        .from('collections')
        .select('actual_weight, payout')
        .eq('user_id', currentUser.id)
        .eq('status', 'completed')
        .gte('created_at', startOfMonth);

    let monthTotal = 0;
    let earningsTotal = parseFloat(currentUser.wallet_balance || 0);

    if (monthlyCollections) {
        monthTotal = monthlyCollections.reduce((sum, c) => sum + parseFloat(c.actual_weight || 0), 0);
    }

    if (thisMonth) thisMonth.innerHTML = `${monthTotal.toFixed(1)} <span>kg</span>`;
    if (totalEarnings) totalEarnings.innerHTML = `₹<span>${earningsTotal.toFixed(2)}</span>`;

    // Load recent activity
    const activityList = document.getElementById('community-activity-list');
    const { data: recentCollections } = await supabase
        .from('collections')
        .select('*')
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false })
        .limit(10);

    if (recentCollections && recentCollections.length > 0 && activityList) {
        activityList.innerHTML = recentCollections.map(c => `
            <li class="history-item">
                <div>
                    <strong>${c.types ? c.types.join(', ') : 'Mixed'}</strong>
                    <p style="font-size: 0.875rem; color: var(--text-muted); margin-top: 0.25rem;">
                        ${new Date(c.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        — ${c.actual_weight || c.estimated_weight} kg
                    </p>
                </div>
                <span class="status ${c.status}">${c.status === 'completed' ? '✅ Completed' : '⏳ Pending'}</span>
            </li>
        `).join('');
    }

    // Type card selection
    const selectedTypes = new Set();
    document.querySelectorAll('.type-card').forEach(card => {
        card.addEventListener('click', () => {
            const type = card.dataset.type;
            if (selectedTypes.has(type)) {
                selectedTypes.delete(type);
                card.classList.remove('selected');
            } else {
                selectedTypes.add(type);
                card.classList.add('selected');
            }
        });
    });

    // Schedule form submission
    const scheduleForm = document.getElementById('community-schedule-form');
    if (scheduleForm) {
        scheduleForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const btn = scheduleForm.querySelector('button[type="submit"]');
            const originalText = btn.textContent;
            btn.textContent = 'Submitting...';
            btn.disabled = true;

            try {
                let weight = parseFloat(document.getElementById('bulk-weight').value);
                const unit = document.getElementById('bulk-weight-unit').value;
                if (unit === 'g') weight /= 1000;

                const address = document.getElementById('community-address').value;
                const pickupDate = document.getElementById('community-pickup-date').value;

                if (selectedTypes.size === 0) {
                    alert('Please select at least one plastic type.');
                    return;
                }

                const { error } = await supabase.from('collections').insert({
                    user_id: currentUser.id,
                    user_name: communityName,
                    user_email: currentUser.email,
                    user_address: address,
                    estimated_weight: weight,
                    types: Array.from(selectedTypes),
                    pickup_date: pickupDate,
                    status: 'pending'
                });

                if (error) throw error;

                alert('Bulk pickup request submitted! A collector will be assigned shortly.');
                scheduleForm.reset();
                selectedTypes.clear();
                document.querySelectorAll('.type-card').forEach(c => c.classList.remove('selected'));
                window.location.reload();
            } catch (err) {
                console.error('Schedule Error:', err);
                alert('Failed to submit request. Please try again.');
            } finally {
                btn.textContent = originalText;
                btn.disabled = false;
            }
        });
    }
});

// Logout
const logoutBtn = document.getElementById('logout-btn');
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        try {
            await supabase.auth.signOut();
            localStorage.removeItem('currentUser');
            window.location.href = 'index.html';
        } catch (error) {
            console.error('Logout Error:', error);
        }
    });
}
