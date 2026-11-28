import {
  LitElement,
  html,
  css
} from "https://unpkg.com/lit-element@2.4.0/lit-element.js?module";

// Shared logic for the badge and the card: config, states, computed values.
class SolarBase extends LitElement {
  ICON_IMPORT = "mdi:import";
  ICON_EXPORT = "mdi:export";
  ICON_AUTO = "mdi:refresh-auto";

  ICON_GRID = "mdi:transmission-tower-import";
  ICON_HOME = "mdi:home";
  ICON_SOLAR = "mdi:solar-power";
  ICON_BATTERY = "mdi:battery";
  ICON_BATTERY_UP = "mdi:battery-arrow-up-outline";
  ICON_BATTERY_DOWN = "mdi:battery-arrow-down-outline";

  global_power = null;
  solar_power = null;
  home_power = null; // Optional
  battery_level = null; // Optional
  battery_power = null; // Optional
  threshold = 50; // Optional
  battery_power_inversion = false; // Optional

  // Cache of the last rendered entity states, used to skip re-renders when
  // the Home Assistant state update does not touch one of our entities.
  _lastStates = null;

  static get properties() {
    return {
      config: {},
    };
  }

  setConfig(config) {
    if (!config.global_power) { throw new Error("global_power is required"); }
    if (!config.solar_power) { throw new Error("solar_power is required"); }

    // Static configuration values are resolved once here instead of on every
    // state update.
    this.threshold = config.threshold ?? 50;
    this.battery_power_inversion = !!config.battery_power_inversion;

    this.config = config;

    // Reset the state cache so the first update with the new config is never skipped.
    this._lastStates = null;
  }

  /**
   * Loaded when the component is added to the DOM.
   */
  connectedCallback() {
    super.connectedCallback();

    const event = new CustomEvent('context-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
    });

    event.context = 'states';
    event.subscribe = true;
    event.callback = this._handleStateUpdate.bind(this);

    this.dispatchEvent(event);
  }

  /**
   * Loaded when the component is removed from the DOM.
   */
  disconnectedCallback() {
    super.disconnectedCallback();

    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
  }

  // Read an entity state as a floored number, or null if missing/not numeric.
  _getNumber(states, entityId) {
    if (!entityId) { return null; }
    const value = parseFloat(states[entityId]?.state);
    return Number.isFinite(value) ? Math.floor(value) : null;
  }

  /**
   * Handles state updates from Home Assistant and updates the component's properties accordingly.
   *
   * @param {Object} states - The current states of all entities in Home Assistant.
   * @param {Function} unsubscribe - A function to call to unsubscribe from state updates when the component is disconnected.
   */
  _handleStateUpdate = (states, unsubscribe) => {
    this._unsubscribe = unsubscribe;

    // Bail out if a required entity is missing or not a number.
    const global_power = this._getNumber(states, this.config.global_power);
    const solar_power = this._getNumber(states, this.config.solar_power);
    if (global_power === null || solar_power === null) { return; }

    // Optional properties.
    const home_power = this._getNumber(states, this.config.home_power);
    const battery_power = this._getNumber(states, this.config.battery_power);
    const raw_battery_level = states[this.config.battery_level]?.state;
    const battery_level = (raw_battery_level != null && raw_battery_level.trim() !== "" && Number.isFinite(Number(raw_battery_level))) ? raw_battery_level : null;

    // Skip re-render when no relevant state changed.
    const fingerprint = [
      states[this.config.global_power]?.state,
      states[this.config.solar_power]?.state,
      this.config.home_power ? states[this.config.home_power]?.state : null,
      this.config.battery_level ? states[this.config.battery_level]?.state : null,
      this.config.battery_power ? states[this.config.battery_power]?.state : null,
    ].join("|");
    if (fingerprint === this._lastStates) { return; }
    this._lastStates = fingerprint;

    this.global_power = global_power;
    this.solar_power = solar_power;
    this.home_power = home_power;
    this.battery_level = battery_level;
    this.battery_power = battery_power;

    // Invert battery power if the option is enabled.
    if (this.battery_power !== null && this.battery_power_inversion) { this.battery_power = -this.battery_power; }

    if (this.requestUpdate) this.requestUpdate();
  }

  // State (GRID / AUTO / EXP) from global_power vs threshold.
  computeState() {
    // Default: No grid usage.
    let icon = this.ICON_AUTO;
    let label = "AUTO";
    let color = "green";

    if(this.global_power < -this.threshold) { // SURPRODUCTION
      icon = this.ICON_EXPORT;
      label = "exp";
      color = "orange";
    }
    if(this.global_power > this.threshold) { // IMPORTATION
      icon = this.ICON_IMPORT;
      label = "grid";
      color = "red";
    }

    return { icon, label, color };
  }

  // Charge (up, green) or discharge (down, red) icon and color; empty at 0.
  batteryPowerState() {
    let icon = "";
    let color = "";

    if (this.battery_power > 0) { icon = this.ICON_BATTERY_UP; color = "#4caf50"; }
    if (this.battery_power < 0) { icon = this.ICON_BATTERY_DOWN; color = "#f44336"; }

    return { icon, color };
  }

  // Battery level color: red < 40%, orange 40-80%, green >= 80%.
  batteryLevelColor() {
    let color = "";

    if (this.battery_level < 40) { color = "#f44336"; }
    if (this.battery_level >= 40) { color = "#ff9800"; }
    if (this.battery_level >= 80) { color = "#4caf50"; }

    return color;
  }

  _openDialog(e) {
    const target    = e.target.closest('[data-entity]');
    const entityId  = target.dataset.entity;

    // Fire the event that opens the standard dialog
    const event = new Event('hass-more-info', {
      bubbles: true,
      composed: true,
    });

    event.detail = { entityId: entityId }; // Replace with your actual entity ID
    this.dispatchEvent(event);
  }
}

class SolarBadge extends SolarBase {
  // State pill (icon + vertical label), from computeState().
  stateIconTemplate() {
    const { icon, label, color } = this.computeState();

    return html `
      <div class="source">
        <ha-state-icon class="source-icon" icon="${icon}"></ha-state-icon>
        <span class="source-name ${color}">${label}</span>
      </div>
    `;
  }

  /**
   * Displays the global power with a grid icon.
   *
   * Always shown, even if the value is 0, as it represents the overall power balance with the grid.
   */
  globalPowerTemplate() {
    if (this.global_power === null) return;

    return html`
      <span class="power" @click="${this._openDialog}" data-entity="${this.config.global_power}">
        <ha-icon icon="${this.ICON_GRID}"></ha-icon> ${this.global_power} W
      </span>
    `;
  }

  homePowerTemplate() {
    if (this.home_power === null) return;

    return html`
      <span class="power" @click="${this._openDialog}" data-entity="${this.config.home_power}">
        <ha-icon icon="${this.ICON_HOME}"></ha-icon> ${this.home_power} W
      </span>
    `;
  }

  /**
   * Displays the solar power with a solar icon.
   *
   * Only shown if solar power is greater than 0.
   */
  solarPowerTemplate() {
    if (this.solar_power === null || this.solar_power == 0) return;

    return html`
    <span class="power" @click="${this._openDialog}" data-entity="${this.config.solar_power}">
      <ha-icon icon="${this.ICON_SOLAR}"></ha-icon>
      <span>${this.solar_power}W</span>
    </span>`;
  }

  /**
   * Displays the battery power with an up or down icon based on the sign of the power.
   *
   * Only shown if battery power is not equal to 0.
   */
  batteryPowerTemplate() {
    if (this.battery_power === null || this.battery_power == 0) return;

    const { icon, color } = this.batteryPowerState();

    return html`
    <span class="power" @click="${this._openDialog}" data-entity="${this.config.battery_power}">
      <ha-icon icon="${icon}" style="color: ${color};"></ha-icon>
      <span>${this.battery_power}W</span>
    </span>`;
  }

  /**
   * Battery level template with color coding based on thresholds.
   *
    * - Red: Below 40%
    * - Orange: Between 40% and 80%
    * - Green: Above 80%
   */
  batteryLevelTemplate() {
    if (this.battery_level === null) return;

    const color = this.batteryLevelColor();

    return html`
      <span class="power" @click="${this._openDialog}" data-entity="${this.config.battery_level}">
        <ha-icon icon="${this.ICON_BATTERY}" style="color: ${color};"></ha-icon>
        <span>${this.battery_level}%</span>
      </span>
    `;
  }

  /**
   * Render the HTML of the card.
   */
  render() {
    if (this.global_power === null || this.solar_power === null) { return html``; }

    return html`
      <ha-badge class="badges">
        <div class="wrapper">
          ${this.stateIconTemplate()}
          <p>
            ${this.globalPowerTemplate()}
            ${this.homePowerTemplate()}
            ${this.solarPowerTemplate()}
            ${this.batteryPowerTemplate()}
            ${this.batteryLevelTemplate()}
          </p>
        </div>
      </ha-badge>
    `;
  }

  /***
   * CSS styles for the card.
   */
  static get styles() {
    return css`
      /**
       * ---------------------------------------------------------------------------------------------------------------
       * GENERAL
       * ---------------------------------------------------------------------------------------------------------------
       */
      ha-badge {
        display: flex;
        font-size: 1rem;
      }

      .wrapper {
        display: flex;
        flex-direction: row;
        align-items: center;
      }

      /**
       * ---------------------------------------------------------------------------------------------------------------
       * SOURCE STATUS (IMPORT/EXPORT/AUTO)
       * ---------------------------------------------------------------------------------------------------------------
       */
      .source {
        display: flex;
        padding: 4px 8px;
        border-radius: 12px;
        line-height: 1;
        align-items: center;
        margin-right: 8px;
        background-color: rgba(255, 255, 255, 0.1);
      }
      .source-name {
        writing-mode: sideways-lr;
        font-size: 9px;
        text-transform: uppercase;
        margin-left: 4px;
      }
      .source-name.red { color: red; }
      .source-name.orange { color: orange; }
      .source-name.green { color: green; }

      /**
       * ---------------------------------------------------------------------------------------------------------------
       * POWER VALUES (GRID/HOME/SOLAR/BATTERY)
       * ---------------------------------------------------------------------------------------------------------------
       */
      .power {
        cursor: pointer;
        margin-right: 4px;
      }

      /**
       * ---------------------------------------------------------------------------------------------------------------
       * RESPONSIVE DESIGN
       * ---------------------------------------------------------------------------------------------------------------
       */
      @media (max-width: 320px) {
        .source { margin-right: 4px; }
      }
    `;
  }
}

// Register component
if (!customElements.get("ha-solar-badge")) {
  customElements.define("ha-solar-badge", SolarBadge);
  console.info(
    `%c 🐲 guillian77/ha-solar-badge %c v2.0.0`,
    'color: green; font-weight: bold;background: black;',
    'background: grey; font-weight: bold; color: #fff'
  )
}

// Register card itself
window.customCards = window.customCards || [];
window.customCards.push({
  type: "ha-solar-card",
  name: "Solar Card",
  preview: true,
  description: "État de consommation et mesures solaires (réseau, maison, solaire, batterie) en tuiles.",
  documentationURL: "https://github.com/guillian77/ha-solar-badge/blob/master/README.md",
});

// Register badge in the badge picker
window.customBadges = window.customBadges || [];
window.customBadges.push({
  type: "ha-solar-badge",
  name: "Solar Badge",
  preview: true,
  description: "État de consommation et mesures solaires (réseau, maison, solaire, batterie) dans un badge.",
  documentationURL: "https://github.com/guillian77/ha-solar-badge/blob/master/README.md",
});
