// Cycle Tracker App
// Stores data in localStorage

const STORAGE_KEY = 'cycle_tracker_data';

// Default settings
const DEFAULT_CYCLE_LENGTH = 28;
const DEFAULT_PERIOD_LENGTH = 5;
const DEFAULT_REMINDER_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

// Mood options for daily check-ins
const MOODS = {
    awful: { emoji: '😞', label: 'Awful' },
    low: { emoji: '😕', label: 'Low' },
    okay: { emoji: '😐', label: 'Okay' },
    good: { emoji: '🙂', label: 'Good' },
    great: { emoji: '😄', label: 'Great' }
};

// Symptom options for daily check-ins
const SYMPTOMS = [
    'Cramps', 'Headache', 'Bloating', 'Fatigue', 'Acne',
    'Backache', 'Nausea', 'Tender breasts', 'Cravings', 'Insomnia'
];

// Load data from localStorage
function loadData() {
    const fallback = {
        periods: [], // Array of { start: 'YYYY-MM-DD', cycleLength: 28, periodLength: 5 }
        dailyLogs: [], // Array of { date: 'YYYY-MM-DD', mood: 'good', symptoms: ['Cramps'] }
        cycleLength: DEFAULT_CYCLE_LENGTH,
        periodLength: DEFAULT_PERIOD_LENGTH,
        remindersEnabled: false,
        reminderDays: DEFAULT_REMINDER_DAYS,
        notifiedReminders: []
    };

    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored) return fallback;

        const data = JSON.parse(stored);
        return {
            periods: Array.isArray(data.periods) ? data.periods : [],
            dailyLogs: Array.isArray(data.dailyLogs) ? data.dailyLogs : [],
            cycleLength: data.cycleLength || DEFAULT_CYCLE_LENGTH,
            periodLength: data.periodLength || DEFAULT_PERIOD_LENGTH,
            remindersEnabled: Boolean(data.remindersEnabled),
            reminderDays: data.reminderDays !== undefined && data.reminderDays !== null
                ? data.reminderDays
                : DEFAULT_REMINDER_DAYS,
            notifiedReminders: Array.isArray(data.notifiedReminders) ? data.notifiedReminders : []
        };
    } catch (error) {
        console.error('Could not load cycle data:', error);
        return fallback;
    }
}

// Save data to localStorage
function saveData(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// Format date as YYYY-MM-DD
function formatDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// Parse YYYY-MM-DD to a local Date
function parseDate(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
}

// Get today at midnight
function getToday() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
}

// Add days to a date
function addDays(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}

// Calculate whole days between two local dates, avoiding daylight-saving differences
function daysBetween(date1, date2) {
    const first = Date.UTC(date1.getFullYear(), date1.getMonth(), date1.getDate());
    const second = Date.UTC(date2.getFullYear(), date2.getMonth(), date2.getDate());
    return Math.round((second - first) / DAY_MS);
}

// Format date for display
function formatDisplayDate(dateStr) {
    const date = parseDate(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// Get periods in chronological order
function getSortedPeriods(data) {
    return [...data.periods].sort((a, b) => parseDate(a.start) - parseDate(b.start));
}

// Insert or update a daily check-in entry for its date
function upsertDailyLog(data, entry) {
    const logs = Array.isArray(data.dailyLogs) ? data.dailyLogs : [];
    const index = logs.findIndex(log => log.date === entry.date);
    if (index >= 0) {
        logs[index] = entry;
    } else {
        logs.push(entry);
    }
    data.dailyLogs = logs;
    return data;
}

// Remove a daily check-in entry by date
function removeDailyLog(data, date) {
    data.dailyLogs = (Array.isArray(data.dailyLogs) ? data.dailyLogs : [])
        .filter(log => log.date !== date);
    return data;
}

// Calculate average cycle length from recent observed intervals
function getAverageCycleLength(data, sortedPeriods) {
    const intervals = [];

    for (let i = 1; i < sortedPeriods.length; i++) {
        const length = daysBetween(parseDate(sortedPeriods[i - 1].start), parseDate(sortedPeriods[i].start));
        if (length > 0 && length <= 60) intervals.push(length);
    }

    const recentIntervals = intervals.slice(-6);
    if (recentIntervals.length > 0) {
        const total = recentIntervals.reduce((sum, length) => sum + length, 0);
        return Math.round(total / recentIntervals.length);
    }

    const latestPeriod = sortedPeriods[sortedPeriods.length - 1];
    return (latestPeriod && latestPeriod.cycleLength) || data.cycleLength || DEFAULT_CYCLE_LENGTH;
}

// Estimate ovulation using a 14-day luteal phase, adjusted for short cycles
function getOvulationOffset(cycleLength, periodLength) {
    return Math.max(periodLength + 1, cycleLength - 14);
}

// Get personalized predictions based on the latest period and average cycle length
function getPredictions(data) {
    const sortedPeriods = getSortedPeriods(data);
    if (sortedPeriods.length === 0) return null;

    const lastPeriod = sortedPeriods[sortedPeriods.length - 1];
    const lastPeriodDate = parseDate(lastPeriod.start);
    const averageCycleLength = getAverageCycleLength(data, sortedPeriods);
    const periodLength = lastPeriod.periodLength || data.periodLength || DEFAULT_PERIOD_LENGTH;
    const ovulationOffset = getOvulationOffset(averageCycleLength, periodLength);

    const nextPeriodDate = addDays(lastPeriodDate, averageCycleLength);
    const ovulationDate = addDays(lastPeriodDate, ovulationOffset);
    const fertileStart = addDays(ovulationDate, -5);
    const fertileEnd = addDays(ovulationDate, 1);
    const today = getToday();

    return {
        sortedPeriods,
        lastPeriod,
        averageCycleLength,
        periodLength,
        nextPeriod: formatDate(nextPeriodDate),
        ovulation: formatDate(ovulationDate),
        fertileStart: formatDate(fertileStart),
        fertileEnd: formatDate(fertileEnd),
        currentDay: daysBetween(lastPeriodDate, today) + 1
    };
}

// Get cycle phase based on day
function getPhase(day, cycleLength, periodLength, ovulationOffset) {
    if (day <= periodLength) {
        return { name: 'Period', color: '#c62828' };
    } else if (day < ovulationOffset - 1) {
        return { name: 'Follicular', color: '#0277bd' };
    } else if (day <= ovulationOffset + 1) {
        return { name: 'Ovulation', color: '#e91e63' };
    } else if (day < cycleLength - 7) {
        return { name: 'Luteal', color: '#7b1fa2' };
    } else {
        return { name: 'Pre-menstrual', color: '#f57c00' };
    }
}

// Get current cycle info
function getCurrentCycleInfo(data) {
    const predictions = getPredictions(data);
    if (!predictions) return null;

    const ovulationOffset = getOvulationOffset(predictions.averageCycleLength, predictions.periodLength);
    return {
        currentDay: predictions.currentDay,
        phase: getPhase(
            predictions.currentDay,
            predictions.averageCycleLength,
            predictions.periodLength,
            ovulationOffset
        ),
        nextPeriod: predictions.nextPeriod,
        lastPeriodStart: predictions.lastPeriod.start,
        cycleLength: predictions.averageCycleLength,
        periodLength: predictions.periodLength
    };
}

// Render current cycle info
function renderCurrentCycle(data) {
    const info = getCurrentCycleInfo(data);

    if (!info) {
        document.getElementById('current-day').textContent = '--';
        document.getElementById('current-phase').textContent = 'No data';
        document.getElementById('next-period').textContent = '--';
        return;
    }

    document.getElementById('current-day').textContent = `Day ${info.currentDay}`;
    document.getElementById('current-phase').textContent = info.phase.name;
    document.getElementById('next-period').textContent = formatDisplayDate(info.nextPeriod);
}

// Render personalized predictions
function renderPredictions(data) {
    const predictions = getPredictions(data);
    const averageCycle = document.getElementById('average-cycle');
    const ovulation = document.getElementById('predicted-ovulation');
    const fertileWindow = document.getElementById('fertile-window');
    const note = document.getElementById('prediction-note');

    if (!predictions) {
        averageCycle.textContent = '--';
        ovulation.textContent = '--';
        fertileWindow.textContent = '--';
        note.textContent = 'Log a period to see personalized predictions.';
        return;
    }

    averageCycle.textContent = `${predictions.averageCycleLength} days`;
    ovulation.textContent = formatDisplayDate(predictions.ovulation);
    fertileWindow.textContent = `${formatDisplayDate(predictions.fertileStart)} – ${formatDisplayDate(predictions.fertileEnd)}`;

    const daysUntilPeriod = daysBetween(getToday(), parseDate(predictions.nextPeriod));
    note.textContent = daysUntilPeriod < 0
        ? 'The predicted period date has passed. Log your period if it has started.'
        : `Next period predicted for ${formatDisplayDate(predictions.nextPeriod)}. Estimates use your average cycle length.`;
}

// Build a brief summary for every logged cycle
function getCycleSummaries(data) {
    const sortedPeriods = getSortedPeriods(data);
    const averageCycleLength = getAverageCycleLength(data, sortedPeriods);

    return sortedPeriods.map((period, index) => {
        const start = parseDate(period.start);
        const nextPeriod = sortedPeriods[index + 1];
        const observedCycleLength = nextPeriod
            ? daysBetween(start, parseDate(nextPeriod.start))
            : averageCycleLength;
        const cycleLength = observedCycleLength > 0 ? observedCycleLength : averageCycleLength;
        const periodLength = period.periodLength || data.periodLength || DEFAULT_PERIOD_LENGTH;
        const ovulationDate = addDays(start, getOvulationOffset(cycleLength, periodLength));
        const nextPeriodDate = nextPeriod ? parseDate(nextPeriod.start) : addDays(start, cycleLength);
        const estimateLabel = nextPeriod ? '' : 'est. ';

        return {
            start: period.start,
            summary: `${cycleLength}-day cycle · Ovulation ${estimateLabel}${formatDisplayDate(formatDate(ovulationDate))} · Next period ${estimateLabel}${formatDisplayDate(formatDate(nextPeriodDate))}`
        };
    });
}

// Render calendar
function renderCalendar(data) {
    const calendar = document.getElementById('calendar');
    const today = getToday();
    const year = today.getFullYear();
    const month = today.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay(); // 0 = Sunday
    const sortedPeriods = getSortedPeriods(data);
    const averageCycleLength = getAverageCycleLength(data, sortedPeriods);
    const predictions = getPredictions(data);
    const dayInfo = {};
    const checkinDates = new Set(
        (Array.isArray(data.dailyLogs) ? data.dailyLogs : []).map(log => log.date)
    );

    // Mark logged periods and estimated fertile windows
    sortedPeriods.forEach((period, index) => {
        const start = parseDate(period.start);
        const nextPeriod = sortedPeriods[index + 1];
        const cycleLength = nextPeriod
            ? daysBetween(start, parseDate(nextPeriod.start))
            : averageCycleLength;
        const periodLength = period.periodLength || data.periodLength || DEFAULT_PERIOD_LENGTH;

        for (let i = 0; i < periodLength; i++) {
            const date = addDays(start, i);
            dayInfo[formatDate(date)] = { type: 'period' };
        }

        const ovulationDay = addDays(start, getOvulationOffset(cycleLength, periodLength));
        for (let i = -5; i <= 1; i++) {
            const date = addDays(ovulationDay, i);
            const key = formatDate(date);
            if (!dayInfo[key]) dayInfo[key] = { type: 'fertile' };
        }
    });

    // Mark the predicted next period on the calendar
    if (predictions) {
        const predictedStart = parseDate(predictions.nextPeriod);
        for (let i = 0; i < predictions.periodLength; i++) {
            const key = formatDate(addDays(predictedStart, i));
            if (!dayInfo[key]) dayInfo[key] = { type: 'predicted-period' };
        }
    }

    let html = '<div class="calendar-header">';
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    dayNames.forEach(name => {
        html += `<span>${name}</span>`;
    });
    html += '</div><div class="calendar">';

    // Empty cells for days before the month starts
    for (let i = 0; i < startDayOfWeek; i++) {
        html += '<div class="calendar-day empty"></div>';
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(year, month, day);
        const dateStr = formatDate(date);
        const isToday = dateStr === formatDate(today);
        const info = dayInfo[dateStr];

        let className = 'calendar-day';
        if (isToday) className += ' today';
        if (info && info.type === 'period') className += ' period';
        if (info && info.type === 'fertile') className += ' fertile';
        if (info && info.type === 'predicted-period') className += ' predicted-period';
        const hasCheckin = checkinDates.has(dateStr);
        if (hasCheckin) className += ' has-checkin';

        html += `<div class="${className}">
            <span class="day-num">${day}</span>
            ${hasCheckin ? '<span class="checkin-dot"></span>' : ''}
        </div>`;
    }

    html += '</div>';
    calendar.innerHTML = html;
}

// Render history with a brief summary for each cycle
function renderHistory(data) {
    const history = document.getElementById('history');

    if (data.periods.length === 0) {
        history.innerHTML = '<div class="empty-state">No periods logged yet</div>';
        return;
    }

    const summaries = getCycleSummaries(data);
    const summaryByStart = new Map(summaries.map(summary => [summary.start, summary.summary]));
    const sortedPeriods = [...data.periods].sort((a, b) => parseDate(b.start) - parseDate(a.start));

    let html = '';
    sortedPeriods.forEach(period => {
        const date = parseDate(period.start);
        const periodLength = period.periodLength || data.periodLength || DEFAULT_PERIOD_LENGTH;
        const summary = summaryByStart.get(period.start);

        html += `<div class="history-item">
            <div class="history-content">
                <div class="date">${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</div>
                <div class="details">${periodLength}-day period</div>
                <div class="cycle-summary">${summary}</div>
            </div>
            <button class="delete-btn" data-index="${data.periods.indexOf(period)}" title="Delete">×</button>
        </div>`;
    });

    history.innerHTML = html;

    history.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', event => {
            const index = parseInt(event.target.dataset.index);
            data.periods.splice(index, 1);
            saveData(data);
            renderAll(data);
            checkReminders(data);
        });
    });
}

// Get reminders that are due within the configured number of days
function getDueReminders(data) {
    if (!data.remindersEnabled) return [];

    const predictions = getPredictions(data);
    if (!predictions) return [];

    const today = getToday();
    const reminderDays = Math.max(0, Number(data.reminderDays) || 0);
    const candidates = [
        {
            key: `period:${predictions.nextPeriod}`,
            date: predictions.nextPeriod,
            title: 'Period reminder',
            message: `Your period is predicted ${daysBetween(today, parseDate(predictions.nextPeriod)) === 0 ? 'today' : `in ${daysBetween(today, parseDate(predictions.nextPeriod))} day(s)`} (${formatDisplayDate(predictions.nextPeriod)}).`
        },
        {
            key: `fertile:${predictions.fertileStart}`,
            date: predictions.fertileStart,
            title: 'Fertile window reminder',
            message: `Your estimated fertile window starts ${formatDisplayDate(predictions.fertileStart)}. Ovulation is estimated for ${formatDisplayDate(predictions.ovulation)}.`
        }
    ];

    return candidates.filter(reminder => {
        const daysUntil = daysBetween(today, parseDate(reminder.date));
        return daysUntil >= 0 && daysUntil <= reminderDays;
    });
}

// Render the in-app reminder banner
function renderReminderBanner(data) {
    const banner = document.getElementById('reminder-banner');
    const dueReminders = getDueReminders(data);

    if (dueReminders.length === 0) {
        banner.hidden = true;
        banner.textContent = '';
        return;
    }

    banner.hidden = false;
    banner.innerHTML = dueReminders.map(reminder => `<div>${reminder.message}</div>`).join('');
}

// Update browser notification status text
function updateReminderStatus() {
    const status = document.getElementById('reminder-status');

    if (!('Notification' in window)) {
        status.textContent = 'Browser notifications are not supported. In-app reminders still work.';
    } else if (Notification.permission === 'granted') {
        status.textContent = 'Browser notifications are enabled.';
    } else if (Notification.permission === 'denied') {
        status.textContent = 'Browser notifications are blocked. In-app reminders still work.';
    } else {
        status.textContent = 'Browser notifications are not enabled. In-app reminders still work.';
    }
}

// Show due reminders and send browser notifications once per predicted event
function checkReminders(data) {
    renderReminderBanner(data);

    if (!data.remindersEnabled || !('Notification' in window) || Notification.permission !== 'granted') {
        return;
    }

    const newReminders = getDueReminders(data).filter(reminder =>
        !data.notifiedReminders.includes(reminder.key)
    );

    let changed = false;
    newReminders.forEach(reminder => {
        try {
            new Notification(reminder.title, { body: reminder.message });
            data.notifiedReminders.push(reminder.key);
            changed = true;
        } catch (error) {
            console.error('Could not show reminder:', error);
        }
    });

    if (changed) saveData(data);
}

// Get observed cycle lengths between consecutive period starts
function getObservedCycleLengths(data) {
    const sortedPeriods = getSortedPeriods(data);
    const cycles = [];

    for (let i = 1; i < sortedPeriods.length; i++) {
        const length = daysBetween(parseDate(sortedPeriods[i - 1].start), parseDate(sortedPeriods[i].start));
        if (length > 0 && length <= 60) {
            cycles.push({ start: sortedPeriods[i - 1].start, length });
        }
    }

    return cycles;
}

// Render the cycle comparison chart (pure CSS bars, no external libraries)
function renderCycleChart(data) {
    const chart = document.getElementById('cycle-chart');
    const allCycles = getObservedCycleLengths(data);

    if (allCycles.length === 0) {
        chart.innerHTML = '<div class="empty-state">Log at least two periods to compare cycle lengths</div>';
        return;
    }

    // Show at most the 10 most recent cycles so bars stay readable
    const cycles = allCycles.slice(-10);
    const average = getAverageCycleLength(data, getSortedPeriods(data));
    const maxLength = Math.max(...cycles.map(cycle => cycle.length), average);
    const BAR_AREA_HEIGHT = 150;

    let barsHtml = '';
    let labelsHtml = '';
    cycles.forEach(cycle => {
        const height = Math.max(4, Math.round((cycle.length / maxLength) * BAR_AREA_HEIGHT));
        barsHtml += `<div class="chart-column">
            <span class="chart-value">${cycle.length}</span>
            <div class="chart-bar" style="height:${height}px"></div>
        </div>`;
        labelsHtml += `<span>${formatDisplayDate(cycle.start)}</span>`;
    });

    const averageBottom = Math.round((average / maxLength) * BAR_AREA_HEIGHT);

    chart.innerHTML = `<div class="chart-plot">
        <div class="chart-average" style="bottom:${averageBottom}px"><span>avg ${average} days</span></div>
        ${barsHtml}
    </div>
    <div class="chart-labels">${labelsHtml}</div>`;
}

// Render recent daily check-ins
function renderCheckinList(data) {
    const list = document.getElementById('checkin-list');
    const logs = Array.isArray(data.dailyLogs) ? data.dailyLogs : [];

    if (logs.length === 0) {
        list.innerHTML = '<div class="empty-state">No check-ins yet</div>';
        return;
    }

    const sorted = [...logs].sort((a, b) => parseDate(b.date) - parseDate(a.date));

    let html = '';
    sorted.forEach(log => {
        const mood = MOODS[log.mood];
        const moodText = mood ? `${mood.emoji} ${mood.label}` : '';
        const symptomsText = (log.symptoms || []).join(', ');
        const parts = [moodText, symptomsText].filter(Boolean);

        html += `<div class="checkin-item">
            <div class="checkin-content">
                <div class="date">${formatDisplayDate(log.date)}</div>
                <div class="checkin-details">${parts.join(' · ') || 'No details'}</div>
            </div>
            <button class="delete-btn" data-date="${log.date}" title="Delete">×</button>
        </div>`;
    });

    list.innerHTML = html;

    list.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', event => {
            removeDailyLog(data, event.target.dataset.date);
            saveData(data);
            renderAll(data);
        });
    });
}

// Populate the check-in form with an existing entry for the given date
function loadCheckinForm(data, date) {
    const entry = (data.dailyLogs || []).find(log => log.date === date);

    document.getElementById('checkin-mood').value = entry ? entry.mood : '';
    document.querySelectorAll('#mood-options .mood-btn').forEach(btn => {
        btn.classList.toggle('selected', Boolean(entry) && btn.dataset.mood === entry.mood);
    });
    document.querySelectorAll('#symptom-options input').forEach(input => {
        input.checked = Boolean(entry) && (entry.symptoms || []).includes(input.value);
    });
    document.getElementById('checkin-hint').textContent = entry
        ? 'Editing existing check-in for this date.'
        : '';
}

// Render everything
function renderAll(data) {
    renderCurrentCycle(data);
    renderPredictions(data);
    renderCalendar(data);
    renderHistory(data);
    renderCycleChart(data);
    renderCheckinList(data);
    renderReminderBanner(data);
    updateReminderStatus();
}

// Initialize app
function init() {
    const data = loadData();
    const todayInput = document.getElementById('start-date');
    const remindersEnabled = document.getElementById('reminders-enabled');
    const reminderDays = document.getElementById('reminder-days');
    const checkinDate = document.getElementById('checkin-date');
    const checkinMood = document.getElementById('checkin-mood');
    const checkinHint = document.getElementById('checkin-hint');

    todayInput.value = formatDate(getToday());
    checkinDate.value = formatDate(getToday());
    remindersEnabled.checked = data.remindersEnabled;
    reminderDays.value = data.reminderDays;

    // Build mood buttons
    const moodOptions = document.getElementById('mood-options');
    Object.entries(MOODS).forEach(([key, mood]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mood-btn';
        btn.dataset.mood = key;
        btn.title = mood.label;
        btn.textContent = mood.emoji;
        btn.addEventListener('click', () => {
            checkinMood.value = key;
            moodOptions.querySelectorAll('.mood-btn').forEach(other => {
                other.classList.toggle('selected', other === btn);
            });
        });
        moodOptions.appendChild(btn);
    });

    // Build symptom checkboxes
    const symptomOptions = document.getElementById('symptom-options');
    SYMPTOMS.forEach(symptom => {
        const label = document.createElement('label');
        label.className = 'symptom-chip';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = symptom;
        label.appendChild(input);
        label.appendChild(document.createTextNode(` ${symptom}`));
        symptomOptions.appendChild(label);
    });

    checkinDate.addEventListener('change', () => loadCheckinForm(data, checkinDate.value));

    document.getElementById('checkin-form').addEventListener('submit', event => {
        event.preventDefault();

        const date = checkinDate.value;
        const mood = checkinMood.value;
        const symptoms = [...document.querySelectorAll('#symptom-options input:checked')]
            .map(input => input.value);

        if (!mood && symptoms.length === 0) {
            checkinHint.textContent = 'Select a mood or at least one symptom.';
            return;
        }

        upsertDailyLog(data, { date, mood, symptoms });
        saveData(data);
        renderAll(data);

        event.target.reset();
        checkinDate.value = formatDate(getToday());
        checkinMood.value = '';
        moodOptions.querySelectorAll('.mood-btn').forEach(btn => btn.classList.remove('selected'));
        checkinHint.textContent = '';
    });

    document.getElementById('period-form').addEventListener('submit', event => {
        event.preventDefault();

        const startDate = document.getElementById('start-date').value;
        const cycleLength = parseInt(document.getElementById('cycle-length').value);
        const periodLength = parseInt(document.getElementById('period-length').value);
        const existingIndex = data.periods.findIndex(period => period.start === startDate);

        if (existingIndex >= 0) {
            data.periods[existingIndex] = { start: startDate, cycleLength, periodLength };
        } else {
            data.periods.push({ start: startDate, cycleLength, periodLength });
        }

        data.cycleLength = cycleLength;
        data.periodLength = periodLength;
        saveData(data);
        renderAll(data);
        checkReminders(data);

        event.target.reset();
        todayInput.value = formatDate(getToday());
    });

    remindersEnabled.addEventListener('change', () => {
        data.remindersEnabled = remindersEnabled.checked;
        saveData(data);
        renderAll(data);
        checkReminders(data);
    });

    reminderDays.addEventListener('change', () => {
        const value = parseInt(reminderDays.value);
        data.reminderDays = Math.min(14, Math.max(0, Number.isNaN(value) ? DEFAULT_REMINDER_DAYS : value));
        reminderDays.value = data.reminderDays;
        saveData(data);
        renderAll(data);
        checkReminders(data);
    });

    document.getElementById('enable-notifications').addEventListener('click', async () => {
        if (!('Notification' in window)) {
            updateReminderStatus();
            return;
        }

        try {
            if (Notification.permission === 'default') {
                await Notification.requestPermission();
            }
            updateReminderStatus();
            checkReminders(data);
        } catch (error) {
            console.error('Could not request notification permission:', error);
            updateReminderStatus();
        }
    });

    renderAll(data);
    checkReminders(data);

    // Check for due reminders while the app is open
    setInterval(() => checkReminders(data), 60 * 60 * 1000);
}

// Start app
init();
