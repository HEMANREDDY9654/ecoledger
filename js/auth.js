import { supabase } from './supabase-config.js';

const authForm = document.getElementById('auth-form');
const authError = document.getElementById('auth-error');
const logoutBtn = document.getElementById('logout-btn');

if (authForm) {
    authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        authError.classList.remove('show');
        const authSubmitBtn = document.getElementById('auth-submit-btn');
        const originalBtnText = authSubmitBtn.textContent;
        authSubmitBtn.textContent = 'Processing...';
        authSubmitBtn.disabled = true;

        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;
        const nameInput = document.getElementById('name');

        const mode = window.currentMode || 'login';
        const role = window.currentRole || 'household';

        try {
            if (mode === 'register') {
                authSubmitBtn.textContent = 'Creating account...';

                const fullName = nameInput ? (nameInput.value || email.split('@')[0]) : email.split('@')[0];

                // Sign up with Supabase Auth — pass role + name as user_metadata
                // The database trigger (handle_new_user) auto-creates the profile row
                const { data: authData, error: authErr } = await supabase.auth.signUp({
                    email,
                    password,
                    options: {
                        data: {
                            full_name: fullName,
                            role: role
                        }
                    }
                });

                if (authErr) throw authErr;

                const user = authData.user;
                if (!user) throw new Error("Registration failed. Please try again.");

                // Small delay to let the trigger create the profile
                await new Promise(resolve => setTimeout(resolve, 500));

                // Fetch the auto-created profile
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .single();

                authSubmitBtn.textContent = 'Redirecting...';
                localStorage.setItem('currentUser', JSON.stringify(profile || {
                    id: user.id, name: fullName, email: email, role: role,
                    wallet_balance: 0, total_recycled: 0, total_collected: 0,
                    total_processed_payouts: 0, inventory_pet: 0, inventory_hdpe: 0, inventory_ldpe: 0
                }));
                authForm.reset();
                redirectUser(role);

            } else if (mode === 'login') {
                authSubmitBtn.textContent = 'Authenticating...';

                // 1. Sign in
                const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
                    email,
                    password
                });

                if (authErr) throw authErr;

                authSubmitBtn.textContent = 'Loading profile...';

                // 2. Fetch profile (with retry)
                let profile = null;
                for (let attempt = 0; attempt < 3; attempt++) {
                    const { data, error: pErr } = await supabase
                        .from('profiles')
                        .select('*')
                        .eq('id', authData.user.id)
                        .single();

                    if (data && !pErr) {
                        profile = data;
                        break;
                    }
                    await new Promise(r => setTimeout(r, 600));
                }

                // Auto-create profile if missing (for users registered before trigger)
                if (!profile) {
                    const meta = authData.user.user_metadata || {};
                    const newProfile = {
                        id: authData.user.id,
                        email: email,
                        name: meta.full_name || email.split('@')[0],
                        role: role
                    };
                    const { data: created, error: createErr } = await supabase
                        .from('profiles')
                        .insert(newProfile)
                        .select()
                        .single();

                    if (createErr || !created) {
                        await supabase.auth.signOut();
                        throw new Error("Could not create user profile. Please try again.");
                    }
                    profile = created;
                }

                if (profile.role !== role) {
                    await supabase.auth.signOut();
                    showError(`Please log in using the ${profile.role} tab.`);
                    return;
                }

                authSubmitBtn.textContent = 'Redirecting...';
                localStorage.setItem('currentUser', JSON.stringify(profile));
                authForm.reset();
                redirectUser(profile.role);

            } else if (mode === 'forgot_password') {
                authSubmitBtn.textContent = 'Sending email...';

                const { error } = await supabase.auth.resetPasswordForEmail(email);
                if (error) throw error;

                alert(`Password reset email sent to ${email}. Check your inbox.`);
                window.currentMode = 'login';
                if (typeof window.updateModalUI === 'function') window.updateModalUI();
            }
        } catch (error) {
            console.error("Auth Error:", error);
            let errorMsg = error.message || "An unknown error occurred.";

            // Supabase-friendly error messages
            if (errorMsg.includes('already registered')) errorMsg = "Email already registered.";
            else if (errorMsg.includes('Invalid login')) errorMsg = "Invalid email or password.";
            else if (errorMsg.includes('Password should be')) errorMsg = "Password should be at least 6 characters.";
            else if (errorMsg.includes('User not found')) errorMsg = "No account found with this email.";
            else if (errorMsg.includes('Email not confirmed')) errorMsg = "Please confirm your email before logging in.";

            showError(errorMsg);
        } finally {
            if (authSubmitBtn.textContent !== 'Redirecting...') {
                authSubmitBtn.textContent = originalBtnText;
                authSubmitBtn.disabled = false;
            }
        }
    });
}

function showError(msg) {
    authError.textContent = msg;
    authError.classList.add('show');
}

function redirectUser(role) {
    if (role === 'collector') {
        window.location.href = 'collector.html';
    } else if (role === 'community') {
        window.location.href = 'community_dashboard.html';
    } else {
        window.location.href = 'dashboard.html';
    }
}

// Auth State Observer - auto-redirect if already logged in on index page
document.addEventListener("DOMContentLoaded", async () => {
    const { data: { session } } = await supabase.auth.getSession();

    if (session && (window.location.pathname.endsWith('index.html') || window.location.pathname === '/')) {
        let currentUserData = JSON.parse(localStorage.getItem('currentUser'));

        if (!currentUserData || currentUserData.id !== session.user.id) {
            try {
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', session.user.id)
                    .single();

                if (profile) {
                    currentUserData = profile;
                    localStorage.setItem('currentUser', JSON.stringify(currentUserData));
                }
            } catch (e) {
                console.error("Error fetching user session", e);
            }
        }

        if (currentUserData) {
            redirectUser(currentUserData.role);
        }
    }
});

// Logout
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        try {
            await supabase.auth.signOut();
            localStorage.removeItem('currentUser');
            window.location.href = 'index.html';
        } catch (error) {
            console.error("Logout Error:", error);
        }
    });
}

// Google Sign-In (households only)
const googleSignInBtn = document.getElementById('google-signin-btn');
if (googleSignInBtn) {
    googleSignInBtn.addEventListener('click', async () => {
        try {
            googleSignInBtn.textContent = 'Connecting...';
            googleSignInBtn.disabled = true;

            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: window.location.origin + '/index.html',
                    queryParams: {
                        access_type: 'offline',
                        prompt: 'consent'
                    }
                }
            });

            if (error) throw error;
            // Browser will redirect to Google — no further code runs here
        } catch (error) {
            console.error("Google Sign-In Error:", error);
            const authErr = document.getElementById('auth-error');
            if (authErr) {
                authErr.textContent = "Google sign-in failed. Please try again.";
                authErr.classList.add('show');
            }
            googleSignInBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg> Continue with Google`;
            googleSignInBtn.disabled = false;
        }
    });
}
