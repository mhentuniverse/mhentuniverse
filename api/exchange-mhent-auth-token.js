const { cert, getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

const PROJECT_ID = 'mhentuniverse';

function getFirebaseAdmin() {
    const existingApp = getApps().find(app => app.name === '[DEFAULT]');
    if (existingApp) return getAuth(existingApp);

    const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!rawServiceAccount) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT is not configured.');
    }

    let serviceAccount;
    try {
        serviceAccount = JSON.parse(rawServiceAccount);
    } catch (error) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT must contain valid JSON.');
    }

    if (
        serviceAccount.project_id !== PROJECT_ID ||
        !serviceAccount.client_email ||
        !serviceAccount.private_key
    ) {
        throw new Error('FIREBASE_SERVICE_ACCOUNT is missing required project credentials.');
    }

    const app = initializeApp({
        credential: cert(serviceAccount),
        projectId: PROJECT_ID
    });
    return getAuth(app);
}

module.exports = async (req, res) => {
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method not allowed.' });
    }

    const authorization = req.headers.authorization || '';
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) {
        return res.status(401).json({ error: 'A Firebase sign-in token is required.' });
    }

    try {
        const firebaseAuth = getFirebaseAdmin();
        const decodedToken = await firebaseAuth.verifyIdToken(match[1], true);
        const customToken = await firebaseAuth.createCustomToken(decodedToken.uid);
        return res.status(200).json({ customToken });
    } catch (error) {
        if (error.code && String(error.code).startsWith('auth/')) {
            return res.status(401).json({ error: 'Your sign-in session has expired. Please sign in again.' });
        }

        console.error('MHEnt auth token exchange failed:', error);
        return res.status(500).json({ error: 'Unable to synchronize your Firebase sign-in.' });
    }
};
