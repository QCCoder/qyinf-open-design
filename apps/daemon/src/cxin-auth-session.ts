import session from 'express-session';

declare module 'express-session' {
  interface SessionData {
    cxinUserId?: string;
  }
}

export function createCxinSession(): ReturnType<typeof session> {
  return session({
    secret: process.env.CXIN_SESSION_SECRET || 'dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 },
  });
}
