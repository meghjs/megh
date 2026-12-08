import { hostname } from "os";

/**
 * This process's name on the dashboard: INSTANCE_NAME (set per service in
 * docker-compose.yml), else the hostname, which in Docker is the container id.
 */
export const instanceName = process.env.INSTANCE_NAME || hostname();
