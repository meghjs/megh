/**
 * @copyright 2024
 * @author Tareq Hossain
 * @email xtrinsic96@gmail.com
 * @url https://github.com/xtareq
 */
/**
 * Metadata keys and the controller registry. Internal: not exported from the
 * package.
 */
export const ROUTE_META_KEY = Symbol("iroute:options");
export const CONTROLLER_META_KEY = Symbol("icontroller:options");
export const PARAM_META_KEY = Symbol("iparam:options");
export const QUERY_META_KEY = Symbol("iquery:options");
export const REQUEST_BODY_META_KEY = Symbol("ibody:options");
export const REQUEST_BODY_FILE_KEY = Symbol("ifile:options");
export const REQUEST_BODY_FILES_KEY = Symbol("ifiles:options");
export const REQUEST_USER_META_KEY = Symbol("iuser:options");
export const REQUEST_HEADER_META_KEY = Symbol("iheader:options");
export const REQUEST_SESSION_META_KEY = Symbol("isession:options");
export const AUTHORIZATION_META_KEY = Symbol("iauthorization:options");
export const PUBLIC_META_KEY = Symbol("megh:public");
export const AUTHENTICATION_META_KEY = Symbol("megh:authentication");

const controllerRegistry = new Set<Function>();

export function registerController(controller: Function) {
  controllerRegistry.add(controller);
}
export function getRegisteredControllers(): Function[] {
  return Array.from(controllerRegistry);
}

export const API_CONTROLLER_METADATA_KEY = Symbol("apiController");

export function isController(target: Function): boolean {
  return Reflect.getMetadata(API_CONTROLLER_METADATA_KEY, target) === true;
}
