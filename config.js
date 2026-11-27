/* Canada Rate Pulse settings. This is the only file you should need to edit. */
window.RATE_PULSE_CONFIG = {
  broker: {
    name: 'Ted Vailas',
    title: 'Mortgage Broker',
    brokerage: 'Dominion Lending Centres Mainstream Mortgages',
    city: 'Winnipeg, Manitoba',
    email: 'ted@tedvailas.com',
    phone: '',            /* e.g. '204-555-0123'. Leave blank to hide. */
    licence: '',          /* Your licence or registration number, if your regulator or DLC requires it in advertising. */
    brokerageLicence: '', /* Brokerage licence number, if required. */
    website: 'https://www.tedvailas.com',
    bookingUrl: 'https://www.tedvailas.com'
  },
  /* HubSpot forms. Create two forms in HubSpot (Marketing > Forms), then paste each form's GUID here.
     Scenario form fields: firstname, email, phone, message.  Alerts form fields: email.
     Leave blank and the page falls back to a copy-and-email option. */
  hubspot: {
    portalId: '342935489',
    scenarioFormGuid: '',
    alertsFormGuid: ''
  },
  /* Public address of the dashboard, used for link previews on social media. */
  siteUrl: 'https://tvailas.github.io/rate-pulse/'
};
