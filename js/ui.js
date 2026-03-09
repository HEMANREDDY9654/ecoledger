const authModal = document.getElementById('auth-modal');
const modalTitle = document.getElementById('modal-title');
const modalSubtitle = document.getElementById('modal-subtitle');
const nameGroup = document.getElementById('name-group');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authSwitchText = document.getElementById('auth-switch-text');
const authSwitchLink = document.getElementById('auth-switch-link');
const roleBtns = document.querySelectorAll('.toggle-btn');
const passwordGroup = document.getElementById('password-group');
const forgotPasswordLinkContainer = document.getElementById('forgot-password-link-container');
const resetCodeGroup = document.getElementById('reset-code-group');
const newPasswordGroup = document.getElementById('new-password-group');
const forgotPasswordLink = document.getElementById('forgot-password-link');

window.currentMode = 'login'; // login or register
window.currentRole = 'household'; // household, community, or collector

function openModal(mode) {
    window.currentMode = mode;
    updateModalUI();
    authModal.classList.remove('hidden');
}

function closeModal() {
    authModal.classList.add('hidden');
}

function updateModalUI() {
    window.updateModalUI_func = true;
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const resetCodeInput = document.getElementById('reset-code');
    const newPasswordInput = document.getElementById('new-password');

    nameGroup.style.display = 'none';
    passwordGroup.style.display = 'block';
    forgotPasswordLinkContainer.style.display = 'none';
    resetCodeGroup.style.display = 'none';
    newPasswordGroup.style.display = 'none';
    emailInput.parentElement.style.display = 'block';

    // Default required states
    emailInput.required = true;
    passwordInput.required = false;
    resetCodeInput.required = false;
    newPasswordInput.required = false;

    if (window.currentMode === 'login') {
        modalTitle.textContent = 'Welcome Back';
        modalSubtitle.textContent = 'Log in to manage your digital wallet.';
        forgotPasswordLinkContainer.style.display = 'block';
        passwordInput.required = true;
        authSubmitBtn.textContent = 'Log In';
        authSwitchText.innerHTML = 'Don\'t have an account? <a href="#" id="auth-switch-link">Register here</a>';
    } else if (window.currentMode === 'register') {
        modalTitle.textContent = 'Create Account';
        modalSubtitle.textContent = 'Join the recycling revolution.';
        nameGroup.style.display = 'block';
        passwordInput.required = true;
        authSubmitBtn.textContent = 'Register';
        authSwitchText.innerHTML = 'Already have an account? <a href="#" id="auth-switch-link">Log in here</a>';
    } else if (window.currentMode === 'forgot_password') {
        modalTitle.textContent = 'Reset Password';
        modalSubtitle.textContent = 'Enter your email to receive a reset code.';
        passwordGroup.style.display = 'none';
        authSubmitBtn.textContent = 'Send Code';
        authSwitchText.innerHTML = 'Remembered? <a href="#" id="auth-switch-link">Log in here</a>';
    } else if (window.currentMode === 'verify_code') {
        modalTitle.textContent = 'Set New Password';
        modalSubtitle.textContent = 'Enter the 6-digit code sent to your email to reset your password.';
        emailInput.parentElement.style.display = 'none';
        passwordGroup.style.display = 'none';
        resetCodeGroup.style.display = 'block';
        newPasswordGroup.style.display = 'block';
        emailInput.required = false;
        resetCodeInput.required = true;
        newPasswordInput.required = true;
        authSubmitBtn.textContent = 'Update Password';
        authSwitchText.innerHTML = 'Back to <a href="#" id="auth-switch-link">Log in</a>';
    }

    window.updateModalUI = updateModalUI;

    // Re-attach event listener to new DOM element
    const switchLink = document.getElementById('auth-switch-link');
    if (switchLink) {
        switchLink.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.currentMode === 'login') window.currentMode = 'register';
            else window.currentMode = 'login';
            updateModalUI();
        });
    }
}

if (forgotPasswordLink) {
    forgotPasswordLink.addEventListener('click', (e) => {
        e.preventDefault();
        window.currentMode = 'forgot_password';
        updateModalUI();
    });
}

// Role toggle
roleBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        // Remove active class from all
        roleBtns.forEach(b => b.classList.remove('active'));
        // Add active to clicked
        e.target.classList.add('active');
        window.currentRole = e.target.dataset.role;

        // Show Google sign-in for households and communities (not collectors)
        const googleSection = document.getElementById('google-signin-section');
        if (googleSection) {
            googleSection.style.display = window.currentRole !== 'collector' ? 'block' : 'none';
        }
    });
});

// Close modal when clicking outside
window.addEventListener('click', (e) => {
    if (e.target === authModal) {
        closeModal();
    }
});
