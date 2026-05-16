/**
 * NotificationDispatcher — routes domain events to in-app notifications and email.
 */
export { Events, ESCALATION_EVENTS } from '../constants/notificationEvents.js';
export { dispatchNotification as dispatch } from './notification/dispatcher.js';
