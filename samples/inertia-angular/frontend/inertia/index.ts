// The Angular adapter for Inertia.js, kept in the sample for now. It would
// move to its own package once Megh supports Angular in `megh add inertia`.
export { router } from '@inertiajs/core';
export { InertiaApp } from './app.component';
export { createInertiaApp, type CreateInertiaAppOptions } from './create-inertia-app';
export { InertiaForm, useForm } from './form';
export { InertiaLink } from './link.directive';
export { usePage } from './state';
