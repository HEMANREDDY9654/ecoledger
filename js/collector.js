import { supabase } from './supabase-config.js';

const collectorDisplayName = document.getElementById('collector-display-name');
const todayCollections = document.getElementById('today-collections');
const totalCollected = document.getElementById('total-collected');
const totalPayouts = document.getElementById('total-payouts');
const requestsContainer = document.getElementById('requests-container');
const verifyForm = document.getElementById('verify-form');
const verifyError = document.getElementById('verify-error');
const verifyModal = document.getElementById('verify-modal');
const logoutBtn = document.getElementById('logout-btn');
const invPet = document.getElementById('inv-pet');
const invHdpe = document.getElementById('inv-hdpe');
const invLdpe = document.getElementById('inv-ldpe');
const dispatchBtn = document.getElementById('dispatch-btn');

let currentCollector = null;
let currentVerificationId = null;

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
        await new Promise(r => setTimeout(r, 800));
    }

    // Fallback to localStorage cache if DB fetch fails
    if (!profile) {
        const cached = JSON.parse(localStorage.getItem('currentUser'));
        if (cached && cached.id === session.user.id && cached.role === 'collector') {
            profile = cached;
        } else {
            await supabase.auth.signOut();
            localStorage.removeItem('currentUser');
            window.location.href = 'index.html';
            return;
        }
    }

    if (profile.role !== 'collector') {
        window.location.href = profile.role === 'household' ? 'dashboard.html' : 'index.html';
        return;
    }

    currentCollector = profile;
    localStorage.setItem('currentUser', JSON.stringify(currentCollector));
    loadCollectorData();
    loadPendingRequests();
});

function loadCollectorData() {
    if (collectorDisplayName) collectorDisplayName.textContent = currentCollector.name || "Collector Admin";
    if (totalCollected) totalCollected.textContent = Number(currentCollector.total_collected || 0).toFixed(2) + " kg";
    if (totalPayouts) totalPayouts.textContent = "₹" + Number(currentCollector.total_processed_payouts || 0).toFixed(2);

    if (invPet) invPet.textContent = Number(currentCollector.inventory_pet || 0).toFixed(2) + " kg";
    if (invHdpe) invHdpe.textContent = Number(currentCollector.inventory_hdpe || 0).toFixed(2) + " kg";
    if (invLdpe) invLdpe.textContent = Number(currentCollector.inventory_ldpe || 0).toFixed(2) + " kg";
}

async function loadPendingRequests() {
    const { data: pendingCollections, error } = await supabase
        .from('collections')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

    if (error) {
        console.error("Error loading pending requests:", error);
        return;
    }

    if (todayCollections) {
        todayCollections.textContent = (pendingCollections || []).length;
    }

    if (requestsContainer) {
        requestsContainer.innerHTML = '';
        (pendingCollections || []).forEach(data => {
            const card = document.createElement('div');
            card.className = 'request-card';
            card.innerHTML = `
                <div class="request-header">
                    <div class="user-info">
                        <h4>${data.user_name || "Household"}</h4>
                        <span>${data.user_address || data.user_email}</span>
                    </div>
                    <span class="badge pending">${new Date(data.pickup_date || data.created_at).toLocaleDateString()}</span>
                </div>
                <div class="estimate-details">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem;">
                        <span>Expected Weight:</span>
                        <strong>${data.estimated_weight} kg</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span>Types:</span>
                        <strong>${(data.types || []).join(', ')}</strong>
                    </div>
                </div>
                <div class="action-buttons">
                    <button class="btn btn-verify" onclick="window.startVerification('${data.id}')">Verify & Process</button>
                </div>
            `;
            requestsContainer.appendChild(card);
        });
    }
}

window.startVerification = function (requestId) {
    currentVerificationId = requestId;
    if (verifyError) verifyError.textContent = "";
    const vForm = document.getElementById('verify-form');
    if (vForm) vForm.reset();
    const calcPayout = document.getElementById('calc-payout');
    if (calcPayout) calcPayout.textContent = "0.00";
    if (verifyModal) verifyModal.classList.remove('hidden');
}

if (verifyForm) {
    verifyForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!currentVerificationId) return;

        let pet = parseFloat(document.getElementById('pet-weight').value) || 0;
        if (document.getElementById('pet-unit').value === 'g') pet /= 1000;

        let hdpe = parseFloat(document.getElementById('hdpe-weight').value) || 0;
        if (document.getElementById('hdpe-unit').value === 'g') hdpe /= 1000;

        let ldpe = parseFloat(document.getElementById('ldpe-weight').value) || 0;
        if (document.getElementById('ldpe-unit').value === 'g') ldpe /= 1000;

        const totalWeight = pet + hdpe + ldpe;
        const payout = (pet * 15) + (hdpe * 20) + (ldpe * 10);

        if (totalWeight <= 0) {
            if (verifyError) verifyError.textContent = "Please enter valid weights.";
            return;
        }

        try {
            // 1. Get the collection request to find the user
            const { data: req, error: fetchErr } = await supabase
                .from('collections')
                .select('*')
                .eq('id', currentVerificationId)
                .single();

            if (fetchErr || !req) throw new Error("Request not found");

            // 2. Update collection status to completed
            const { error: updateErr } = await supabase
                .from('collections')
                .update({
                    status: 'completed',
                    actual_weight: totalWeight,
                    payout: payout,
                    processed_by: currentCollector.id,
                    processed_at: new Date().toISOString()
                })
                .eq('id', currentVerificationId);

            if (updateErr) throw updateErr;

            // 3. Update household user's wallet + recycled stats
            const { data: householdUser } = await supabase
                .from('profiles')
                .select('wallet_balance, total_recycled')
                .eq('id', req.user_id)
                .single();

            if (householdUser) {
                await supabase
                    .from('profiles')
                    .update({
                        wallet_balance: Number(householdUser.wallet_balance || 0) + payout,
                        total_recycled: Number(householdUser.total_recycled || 0) + totalWeight
                    })
                    .eq('id', req.user_id);
            }

            // 4. Update collector's own stats + inventory
            await supabase
                .from('profiles')
                .update({
                    total_collected: Number(currentCollector.total_collected || 0) + totalWeight,
                    total_processed_payouts: Number(currentCollector.total_processed_payouts || 0) + payout,
                    inventory_pet: Number(currentCollector.inventory_pet || 0) + pet,
                    inventory_hdpe: Number(currentCollector.inventory_hdpe || 0) + hdpe,
                    inventory_ldpe: Number(currentCollector.inventory_ldpe || 0) + ldpe
                })
                .eq('id', currentCollector.id);

            // Refresh collector data from DB
            const { data: freshProfile } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', currentCollector.id)
                .single();

            if (freshProfile) {
                currentCollector = freshProfile;
                localStorage.setItem('currentUser', JSON.stringify(currentCollector));
            }

            alert(`Successfully processed. ₹${payout.toFixed(2)} credited to user.`);
            if (verifyModal) verifyModal.classList.add('hidden');

            loadCollectorData();
            loadPendingRequests();

        } catch (error) {
            console.error("Error processing verification", error);
            if (verifyError) verifyError.textContent = "Failed to process collection.";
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

if (dispatchBtn) {
    dispatchBtn.addEventListener('click', async () => {
        if (Number(currentCollector.inventory_pet || 0) === 0 &&
            Number(currentCollector.inventory_hdpe || 0) === 0 &&
            Number(currentCollector.inventory_ldpe || 0) === 0) {
            alert("No inventory to dispatch to factory.");
            return;
        }

        if (confirm("Are you sure you want to dispatch all current inventory to the recycling factory?")) {
            const { error } = await supabase
                .from('profiles')
                .update({
                    inventory_pet: 0,
                    inventory_hdpe: 0,
                    inventory_ldpe: 0
                })
                .eq('id', currentCollector.id);

            if (error) {
                alert("Failed to dispatch inventory.");
                return;
            }

            currentCollector.inventory_pet = 0;
            currentCollector.inventory_hdpe = 0;
            currentCollector.inventory_ldpe = 0;
            localStorage.setItem('currentUser', JSON.stringify(currentCollector));

            alert("Inventory successfully dispatched to the factory!");
            loadCollectorData();
        }
    });
}
