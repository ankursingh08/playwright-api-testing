import {expect, test} from "@playwright/test";

// A JWT is three base64url parts joined by dots (same pattern as the `Jwt` schema in the spec).
const JWT = /^[\w-]+\.[\w-]+\.[\w-]+$/

// ===========   POST /auth/register  ===================

test.describe('POST /auth/register', () => {
    test(`register new user`, async ({request}) => {

        const email = `test-${crypto.randomUUID()}@example.com`

        const registerRes = await request.post('/auth/register', {
            data: {
                email,
                password: 'password123'
            }
        })

        expect(registerRes.status()).toBe(201);

        const registerBody = await registerRes.json();

        expect(registerBody).toEqual({
            accessToken: expect.stringMatching(JWT),
            refreshToken: expect.stringMatching(JWT),
            user: {
                id: expect.stringMatching(/^user-/),    // checks that it starts with user-
                email,
                role: 'customer'
            }
        })
        expect(registerBody.accessToken).not.toBe(registerBody.refreshToken)
    })

    test(`duplicate email`, async ({request}) => {

        const email = `test-${crypto.randomUUID()}@example.com`

        const first = await request.post('/auth/register', {
            data: {
                email,
                password: 'password123'
            }
        })

        expect(first.status()).toBe(201);

        const second = await request.post('/auth/register', {
            data: {
                email,
                password: 'password123'
            }
        })

        expect(second.status()).toBe(409);

        const body = await second.json();

        expect(body.error).toBe("CONFLICT")
    });

    test(`invalid details`, async ({request}) => {
        const email = `test-${Date.now()}@`
        const response = await request.post('/auth/register', {
            data: {
                email,
                password: 'pass'
            }
        })
        expect(response.status()).toBe(422)
        const body = await response.json();
        expect(body.error).toBe('VALIDATION_ERROR')
        // Exactly two fields failed: email and password. Each has a list of error messages.
        expect(body.details).toEqual({
            email: expect.any(Array),
            password: expect.any(Array)
        })
    });
});

// ===========   POST /auth/login  ====================

test.describe('POST /auth/login', () => {
    test(`registered user can log in and gets tokens back.`, async ({request}) => {
        const loginRes = await request.post('/auth/login', {
            data: {
                email: "admin@store.test",
                password: "Admin1234!"
            }
        })
        expect(loginRes.status()).toBe(200)
        const loginBody = await loginRes.json()

        expect(loginBody).toEqual({
            accessToken: expect.stringMatching(JWT),
            refreshToken: expect.stringMatching(JWT),
            user: {
                id: 'user-admin',
                email: 'admin@store.test',
                role: 'admin'
            }
        });
        expect(loginBody.accessToken).not.toBe(loginBody.refreshToken);
    })

    test(`wrong password - API rejects a bad password`, async ({request}) => {
        const response = await request.post('/auth/login', {
            data: {
                email: "admin@store.test",
                password: "Admin12!"
            }
        })
        expect(response.status()).toBe(401);
        const body = await response.json()
        expect(body.error).toBe("UNAUTHORIZED");
        expect(body).not.toHaveProperty('accessToken')
    })

    test(`login with email that does not exist`, async ({request}) => {
        // API doesn't tell an attacker which emails are registered. Wrong password and unknown email must look exactly the same

        const wrongPasswordRes = await request.post('/auth/login', {
            data: {
                email: "admin@store.test",
                password: "wrongPassword"
            }
        })
        expect(wrongPasswordRes.status()).toBe(401);
        const wrongPasswordBody = await wrongPasswordRes.json()

        const unknownEmailRes = await request.post('/auth/login', {
            data: {
                email: "emailDoesNotExist@store.test",
                password: "Admin1234!"
            }
        })
        expect(unknownEmailRes.status()).toBe(401);
        const unknownEmailBody = await unknownEmailRes.json()

        expect(unknownEmailBody).toEqual(wrongPasswordBody);
    })
});

// ===========   GET /auth/me  =====================

test.describe('GET /auth/me', () => {
    test(`valid token`, async ({request}) => {
        // What it proves: a real access token is accepted, and the API knows which user it belongs to.

        const email = `test-${crypto.randomUUID()}@example.com`

        const registerRes = await request.post('/auth/register', {
            data: {
                email,
                password: "password123"
            }
        })

        expect(registerRes.status()).toBe(201);

        const registerBody = await registerRes.json();

        const meRes = await request.get('/auth/me', {
            headers: {
                Authorization: `Bearer ${registerBody.accessToken}`
            }
        })
        expect(meRes.status()).toBe(200);
        const meBody = await meRes.json();

        expect(meBody).toEqual({
            user: {
                sub: registerBody.user.id,
                email,
                role: 'customer',
                type: 'access',
                iat: expect.any(Number),
                exp: expect.any(Number)
            }
        });
    })

    test(`no token`, async ({request}) => {
        // What it proves: you can't call it without logging in.

        const response = await request.get('/auth/me')

        expect(response.status()).toBe(401)

        const body = await response.json();

        expect(body.error).toBe('UNAUTHORIZED')
        expect(body.message).toBe('Bearer token required')
    });

    test(`text that is not a token`, async ({request}) => {
        // What it proves: random text is rejected. ('123' is not a JWT, so no signature is checked here.)

        const response = await request.get('/auth/me', {
            headers: {
                Authorization: 'Bearer 123'
            }
        })

        expect(response.status()).toBe(401)

        const body = await response.json();

        expect(body.error).toBe('UNAUTHORIZED')
        expect(body.message).toBe('Invalid token')
    });

    test(`token with a changed payload (fake admin)`, async ({request}) => {
        // What it proves: the API checks the token's signature.
        // We take a real customer token, change the role inside it to 'admin', and keep the old signature.
        // The token still looks valid, but the signature no longer matches, so the API must reject it.

        const registerRes = await request.post('/auth/register', {
            data: {
                email: `test-${crypto.randomUUID()}@example.com`,
                password: 'password123'
            }
        })
        expect(registerRes.status()).toBe(201);
        const registerBody = await registerRes.json();

        const [header, payload, signature] = registerBody.accessToken.split('.')
        const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
        const fakePayload = Buffer.from(JSON.stringify({...claims, role: 'admin'})).toString('base64url')
        const fakeToken = `${header}.${fakePayload}.${signature}`

        const meRes = await request.get('/auth/me', {
            headers: {
                Authorization: `Bearer ${fakeToken}`
            }
        })

        expect(meRes.status()).toBe(401)
        const meBody = await meRes.json();
        expect(meBody.error).toBe('UNAUTHORIZED')
        expect(meBody.message).toBe('Invalid token')
    });

    test(`refresh token used as an access token`, async ({request}) => {
        // What it proves: the two token types can't be swapped.

        const email = `test-${crypto.randomUUID()}@example.com`

        const registerRes = await request.post('/auth/register', {
            data: {
                email,
                password: 'password123'
            }
        })

        expect(registerRes.status()).toBe(201);

        const registerBody = await registerRes.json();

        const meRes = await request.get('/auth/me', {
            headers: {
                Authorization: `Bearer ${registerBody.refreshToken}`
            }
        })
        expect(meRes.status()).toBe(401);
        const meBody = await meRes.json();
        expect(meBody.error).toBe('UNAUTHORIZED')
        expect(meBody.message).toBe('Access token required')
    })
});

// ===========   POST /auth/refresh  ===================

test.describe('POST /auth/refresh', () => {
    test(`valid refresh token`, async ({request}) => {
        const email = `test-${crypto.randomUUID()}@example.com`

        const registerRes = await request.post('/auth/register', {
            data: {
                email,
                password: 'password123'
            }
        })

        expect(registerRes.status()).toBe(201)
        const registerBody = await registerRes.json();

        const refreshRes = await request.post('/auth/refresh', {
            data: {
                refreshToken: registerBody.refreshToken
            }
        })

        expect(refreshRes.status()).toBe(200)
        const refreshBody = await refreshRes.json();

        expect(refreshBody).toEqual({accessToken: expect.stringMatching(JWT)})

        const meRes = await request.get('/auth/me', {
            headers: {
                Authorization: `Bearer ${refreshBody.accessToken}`
            }
        })
        expect(meRes.status()).toBe(200)
        const meBody = await meRes.json()
        expect(meBody).toEqual({
            user: {
                sub: registerBody.user.id,
                email,
                role: 'customer',
                type: 'access',
                iat: expect.any(Number),
                exp: expect.any(Number)
            }
        })
    })

    test(`fake refresh token`, async ({request}) => {
        // What it proves: the API only accepts refresh tokens that it created.

        const response = await request.post('/auth/refresh', {
            data: {
                refreshToken: 'not-a-real-token'
            }
        })

        expect(response.status()).toBe(401)
        const body = await response.json()
        expect(body.error).toBe('UNAUTHORIZED')
    });
});

// ===========   POST /auth/logout  ===================

test.describe('POST /auth/logout', () => {
    test(`refresh token stops working after logout`, async ({request}) => {
        // What it proves: logout really cancels the refresh token.

        const email = `test-${crypto.randomUUID()}@example.com`

        const registerRes = await request.post('/auth/register', {
            data: {
                email,
                password: 'password123'
            }
        })

        expect(registerRes.status()).toBe(201);

        const {refreshToken} = await registerRes.json();

        const logoutRes = await request.post('/auth/logout', {
            data: {
                refreshToken
            }
        })
        expect(logoutRes.status()).toBe(204)

        const refreshRes = await request.post('/auth/refresh', {
            data: {
                refreshToken
            }
        })

        expect(refreshRes.status()).toBe(401)
        const refreshBody = await refreshRes.json();
        expect(refreshBody.error).toBe('UNAUTHORIZED')
    })
});
