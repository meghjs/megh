// TODO(megh-upgrade): MEGH_REDIS_URL is now REDIS_URL. Set REDIS_URL where you deploy, then use it here. See https://meghjs.github.io/getting-started/upgrading-0.11#environment-variables
export const redis = { url: process.env.MEGH_REDIS_URL };
export const port = process.env.MEGH_QUEUE_TRANSPORT;
