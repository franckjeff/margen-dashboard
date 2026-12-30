// A report's page: #/bugs/21, by its number, a short link to share. Its old #/bugs/<id> links still open it.
export const bugPath = (bug: { number: number }) => `/bugs/${bug.number}`;
