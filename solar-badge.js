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

  // When true, ignore updates where global_power or solar_power is not numeric.
  require_main_states = true;

  // Cache of the last rendered entity states, used to skip re-renders when
  // the Home Assistant state update does not touch one of our entities.
  _lastStates = null;

  // Latest states received (context or `hass`), replayed by setConfig.
  _states = null;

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

    // States may have arrived before the config (e.g. `hass` set first).
    if (this._states) { this._handleStateUpdate(this._states, this._unsubscribe); }
  }

  // Preview fallback: plain setter, not reactive. The fingerprint in
  // _handleStateUpdate skips renders when nothing relevant changed.
  set hass(hass) {
    if (!hass?.states) { return; }
    this._handleStateUpdate(hass.states, this._unsubscribe);
  }

  static getConfigElement() {
    return document.createElement("ha-solar-editor");
  }

  // Initial config for the picker (HA adds `type`). Picks W / % sensors when
  // found, otherwise placeholders so setConfig does not throw.
  static getStubConfig(hass) {
    const sensors = Object.entries(hass?.states ?? {})
      .filter(([id]) => id.startsWith("sensor."));
    const power = sensors.filter(([, s]) => s.attributes?.device_class === "power"
      || ["W", "kW"].includes(s.attributes?.unit_of_measurement)).map(([id]) => id);
    const level = sensors.filter(([, s]) => s.attributes?.device_class === "battery"
      || s.attributes?.unit_of_measurement === "%").map(([id]) => id);
    // Each sensor is picked at most once (e.g. sensor.solar_grid_export).
    const used = new Set();
    const find = (ids, re, exclude) => {
      const id = ids.find((id) => !used.has(id) && re.test(id) && !(exclude && exclude.test(id)));
      if (id) { used.add(id); }
      return id;
    };

    // Short words (net, pv) only match as a whole `_`/`.` separated token,
    // so "internet" or "planet" are ignored.
    const config = {
      global_power: find(power, /grid|reseau|global|linky|import|(?:^|[._])net(?:[._]|$)/, /batt/) ?? "sensor.grid_power",
      solar_power: find(power, /solar|solaire|(?:^|[._])pv(?:[._]|$)/, /batt/) ?? "sensor.solar_power",
    };
    const home_power = find(power, /home|house|maison|conso|load/, /batt/);
    const battery_power = find(power, /batt/);
    const battery_level = find(level, /batt/);
    if (home_power) { config.home_power = home_power; }
    if (battery_power) { config.battery_power = battery_power; }
    if (battery_level) { config.battery_level = battery_level; }
    return config;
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
    this._states = states;
    if (!this.config) { return; }

    // Bail out if a required entity is missing or not a number.
    const global_power = this._getNumber(states, this.config.global_power);
    const solar_power = this._getNumber(states, this.config.solar_power);
    if (this.require_main_states && (global_power === null || solar_power === null)) { return; }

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

// Card: state in the header, then one tile per configured measure.
class SolarCard extends SolarBase {
  // Keep all tiles (showing "—") when grid or solar power is unavailable.
  require_main_states = false;

  // 1 for the header, 2 per row of up to 3 tiles.
  getCardSize() {
    return 1 + Math.ceil(this.tiles().length / 3) * 2;
  }

  // One tile per configured measure, in display order.
  tiles() {
    const battery = this.batteryPowerState();
    const level_color = this.battery_level === null ? "" : this.batteryLevelColor();

    // Units are spaced like on the badge.
    return [
      { entity: this.config.global_power, name: "Réseau", icon: this.ICON_GRID, value: this.global_power, unit: " W" },
      { entity: this.config.home_power, name: "Maison", icon: this.ICON_HOME, value: this.home_power, unit: " W" },
      { entity: this.config.solar_power, name: "Solaire", icon: this.ICON_SOLAR, value: this.solar_power, unit: "W", grey_at_zero: true },
      { entity: this.config.battery_power, name: "Batterie (W)", icon: battery.icon || this.ICON_BATTERY, color: battery.color, value: this.battery_power, unit: "W", grey_at_zero: true },
      { entity: this.config.battery_level, name: "Batterie (%)", icon: this.ICON_BATTERY, color: level_color, value: this.battery_level, unit: "%" },
    ].filter(tile => tile.entity);
  }

  headerTemplate() {
    // No grid power value, no state.
    const { icon, label, color } = this.global_power === null
      ? { icon: this.ICON_GRID, label: "—", color: "inactive" }
      : this.computeState();

    return html`
      <div class="header">
        ${this.config.title ? html`<span class="title">${this.config.title}</span>` : ""}
        <div class="state ${color}">
          <ha-icon icon="${icon}"></ha-icon>
          <span class="state-label">${label}</span>
        </div>
      </div>
    `;
  }

  // Greyed out when there is no value, or at 0 for solar and battery power.
  tileTemplate({ entity, name, icon, color = "", value, unit, grey_at_zero }) {
    const inactive = value === null || (grey_at_zero && value === 0);

    return html`
      <div class="tile ${inactive ? "inactive" : ""}" @click="${this._openDialog}" data-entity="${entity}">
        <ha-icon icon="${icon}" style="color: ${color};"></ha-icon>
        <span class="tile-name">${name}</span>
        <span class="tile-value">${value === null ? "—" : `${value}${unit}`}</span>
      </div>
    `;
  }

  render() {
    if (!this.config) { return html``; }

    return html`
      <ha-card>
        ${this.headerTemplate()}
        <div class="grid">
          ${this.tiles().map(tile => this.tileTemplate(tile))}
        </div>
      </ha-card>
    `;
  }

  static get styles() {
    return css`
      ha-card {
        display: block;
        height: 100%;
        box-sizing: border-box;
        padding: 16px;
        color: var(--primary-text-color);
      }

      /* Header */
      .header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 16px;
      }
      .title {
        font-size: 1.25rem;
        font-weight: 500;
      }
      .state {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 1.75rem;
        font-weight: bold;
        line-height: 1;
        text-transform: uppercase;
        --mdc-icon-size: 32px;
      }
      .state.red { color: red; }
      .state.orange { color: orange; }
      .state.green { color: green; }
      .state.inactive { color: var(--disabled-text-color); }

      /* Tiles */
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
        gap: 8px;
      }
      .tile {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        padding: 12px 4px;
        border: 1px solid var(--divider-color);
        border-radius: var(--ha-card-border-radius, 12px);
        text-align: center;
        cursor: pointer;
      }
      .tile-name {
        font-size: 0.85rem;
        color: var(--secondary-text-color);
      }
      .tile-value {
        font-size: 1.25rem;
        white-space: nowrap;
      }
      .tile.inactive,
      .tile.inactive .tile-name { color: var(--disabled-text-color); }
    `;
  }
}

// Visual editor shared by the badge and the card. Only element holding `hass`.
class SolarEditor extends LitElement {
  static get properties() {
    return {
      hass: {},
      _config: {},
    };
  }

  setConfig(config) {
    this._config = config;
  }

  connectedCallback() {
    super.connectedCallback();
    this._loadHaForm();
  }

  // HA lazy-loads ha-form: building a built-in card editor loads it.
  async _loadHaForm() {
    if (customElements.get("ha-form") || !window.loadCardHelpers) { return; }
    const helpers = await window.loadCardHelpers();
    const card = await helpers.createCardElement({ type: "button", entity: "sun.sun" });
    await card.constructor.getConfigElement?.();
    await customElements.whenDefined("ha-form");
    this.requestUpdate();
  }

  _schema() {
    const sensor = { entity: { filter: { domain: "sensor" } } };
    const schema = [
      { name: "global_power", required: true, selector: sensor },
      { name: "solar_power", required: true, selector: sensor },
      { name: "home_power", selector: sensor },
      { name: "battery_power", selector: sensor },
      { name: "battery_level", selector: sensor },
      { name: "threshold", selector: { number: { min: 0, mode: "box", unit_of_measurement: "W" } } },
      { name: "battery_power_inversion", selector: { boolean: {} } },
    ];
    // `title` only exists on the card.
    if (this._config?.type === "custom:ha-solar-card") {
      schema.unshift({ name: "title", selector: { text: {} } });
    }
    return schema;
  }

  _computeLabel(schema) {
    return {
      title: "Titre",
      global_power: "Puissance réseau (W)",
      solar_power: "Production solaire (W)",
      home_power: "Consommation maison (W)",
      battery_power: "Puissance batterie (W)",
      battery_level: "Niveau batterie (%)",
      threshold: "Seuil (W)",
      battery_power_inversion: "Inverser la puissance batterie",
    }[schema.name] ?? schema.name;
  }

  render() {
    if (!this.hass || !this._config) { return html``; }

    return html`
      <ha-form
        .hass=${this.hass}
        .data=${{ threshold: 50, battery_power_inversion: false, ...this._config }}
        .schema=${this._schema()}
        .computeLabel=${this._computeLabel}
        @value-changed=${this._valueChanged}
      ></ha-form>
    `;
  }

  _valueChanged(e) {
    e.stopPropagation();
    // ha-form sends the full data (built from _config, so `type` is kept).
    const config = { ...e.detail.value };

    // Drop cleared fields and defaults to keep the YAML short.
    for (const key of Object.keys(config)) {
      if (config[key] === "" || config[key] === undefined || config[key] === null) { delete config[key]; }
    }
    if (config.threshold === 50) { delete config.threshold; }
    if (config.battery_power_inversion === false) { delete config.battery_power_inversion; }

    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config },
      bubbles: true,
      composed: true,
    }));
  }
}

if (!customElements.get("ha-solar-editor")) {
  customElements.define("ha-solar-editor", SolarEditor);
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

if (!customElements.get("ha-solar-card")) {
  customElements.define("ha-solar-card", SolarCard);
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
