// Configuration
const REAL_TOTAL_FRAMES = 4226; 
const FRAME_STEP = 3; 
const USE_FRAMES = Math.floor(REAL_TOTAL_FRAMES / FRAME_STEP); 
const FRAME_PATH = 'public/Video Frames scroll animation/'; 
const FRAME_EXT = '.jpg';
// 5000 is too short for 1400 frames (3.5px per frame = super fast scroll). 
// Increased to 20000 for better control (14px per frame).
const TOTAL_SCROLL_HEIGHT = 20000; 
// Cache Buster to force fresh frame load on each refresh (simulates new user)
const CACHE_BUSTER = Date.now(); 

// --- SCHEDULE CONFIGURATION ---
// 0 = Sunday, 1 = Monday, ..., 6 = Saturday
const SCHEDULE = {
    // Use { month: 0, day: 0 } if exact date is unknown.
    // If set (e.g. { month: 12, day: 15 }), it overrides the "approximate" messages.
    seasonStart: { month: 0, day: 0 }, 
    seasonEnd:   { month: 0, day: 0 }, 
    
    // Hours per day (24h format)
    weekly: {
        0: { open: 6, close: 22 }, // Sunday
        1: { open: 5, close: 22 }, // Monday
        2: { open: 5, close: 22 }, // Tuesday
        3: { open: 5, close: 22 }, // Wednesday
        4: { open: 5, close: 22 }, // Thursday
        5: { open: 5, close: 22 }, // Friday
        6: { open: 6, close: 22 }  // Saturday
    }
};

// Helper
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

// State
let currentLanguage = 'en';
let isLoaded = false;
let canvas, ctx;
let frames = []; 
let lastRenderedFrame = 1;
let statusTimer = null; 

// Smart Loading State
let loadHead = 51; // The primary cursor for loading (follows scroll)
let isBackfilling = false; // Flag for secondary filler task

// --- Initialization ---
document.addEventListener('DOMContentLoaded', async () => {
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }
    window.scrollTo(0, 0);
    
    updateHoursCard(); // Inject schedule into HTML
    scheduleNextStatusUpdate(); 
    initLanguage();
    setupCanvas();
    startLoadingSequence();
});

// --- Dynamic Content Injection ---
function updateHoursCard() {
    // Helper to format time (e.g., 5 -> 5am, 22 -> 10pm)
    const fmt = (h) => {
        const p = h >= 12 ? 'pm' : 'am';
        const v = h % 12 || 12;
        return `${v}${p}`;
    };

    const m_f_open = SCHEDULE.weekly[1].open;
    const m_f_close = SCHEDULE.weekly[1].close;
    
    const s_s_open = SCHEDULE.weekly[0].open;
    const s_s_close = SCHEDULE.weekly[0].close;

    // English
    const cardEn = document.querySelector('#card-hours-rates .card-content[data-lang="en"] .section:first-child');
    if (cardEn) {
        cardEn.innerHTML = `
            <h3>Hours</h3>
            <p>Monday – Friday : ${fmt(m_f_open)} to ${fmt(m_f_close)}</p>
            <p>Saturday – Sunday : ${fmt(s_s_open)} to ${fmt(s_s_close)}</p>
        `;
    }

    // French (Manual translation for am/pm -> h)
    const fmtFr = (h) => `${h}h`;
    const cardFr = document.querySelector('#card-hours-rates .card-content[data-lang="fr"] .section:first-child');
    if (cardFr) {
        cardFr.innerHTML = `
            <h3>Heures</h3>
            <p>Lundi – Vendredi : ${fmtFr(m_f_open)} à ${fmtFr(m_f_close)}</p>
            <p>Samedi – Dimanche : ${fmtFr(s_s_open)} à ${fmtFr(s_s_close)}</p>
        `;
    }
}

// --- Status Scheduling Logic ---
function scheduleNextStatusUpdate() {
    initStatusWidget();

    const now = new Date();
    const seconds = now.getSeconds();
    const ms = now.getMilliseconds();
    
    const msUntilNextMinute = (60 - seconds) * 1000 - ms;
    
    if (statusTimer) clearTimeout(statusTimer);
    
    statusTimer = setTimeout(() => {
        scheduleNextStatusUpdate();
    }, msUntilNextMinute + 50); 
}

// --- Loading Sequence ---
function startLoadingSequence() {
    const loadingVideo = $('#loading-video');
    const overlay = $('#loader-overlay');
    const heroTitle = $('#hero-title');
    const header = $('header'); 

    if (header) header.style.opacity = 0;
    if (heroTitle) heroTitle.style.opacity = 0;

    const preloadPromise = preloadInitialFrames(50);

    loadingVideo.play().catch(e => console.log("Autoplay prevented", e));

    const startExperience = async () => {
        if (isLoaded) return;
        await preloadPromise;
        
        isLoaded = true;
        overlay.classList.add('hidden');
        
        if (frames[1] && frames[1].complete) {
            renderFrame(1);
        } else {
            const img1 = new Image();
            img1.src = getFramePath(1);
            img1.onload = () => { frames[1] = img1; renderFrame(1); };
        }

        if(heroTitle) {
            heroTitle.style.transition = 'opacity 1s ease';
            heroTitle.style.opacity = 1;
        }
        if(header) {
            header.style.transition = 'opacity 1s ease';
            header.style.opacity = 1;
        }

        setTimeout(() => {
            loadingVideo.pause();
            overlay.style.display = 'none';
        }, 1000);

        initScrollAnimations();
        loadAllFrames();
    };

    loadingVideo.addEventListener('ended', startExperience);
    
    const manualStart = () => {
        startExperience();
    };

    setTimeout(() => {
        window.addEventListener('scroll', manualStart, { once: true });
        window.addEventListener('click', manualStart, { once: true });
        window.addEventListener('touchstart', manualStart, { once: true });
    }, 500);
}

// --- Canvas Setup ---
function setupCanvas() {
    const container = $('#video-container');
    canvas = $('#hero-canvas');
    ctx = canvas.getContext('2d');

    const resize = () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        renderFrame(lastRenderedFrame);
    };
    window.addEventListener('resize', resize);
    resize();
}

// Image Management
function getFramePath(virtualIndex) {
    let realIndex = (virtualIndex - 1) * FRAME_STEP + 1;
    if (realIndex > REAL_TOTAL_FRAMES) realIndex = REAL_TOTAL_FRAMES;
    const num = realIndex.toString().padStart(5, '0');
    // Add Cache Buster here to avoid browser caching for testing
    return `${FRAME_PATH}${num}${FRAME_EXT}?v=${CACHE_BUSTER}`;
}

function preloadInitialFrames(count) {
    return new Promise((resolve) => {
        let loaded = 0;
        let target = Math.min(count, USE_FRAMES);
        for (let i = 1; i <= target; i++) {
            const img = new Image();
            img.src = getFramePath(i);
            
            const done = () => {
                loaded++;
                if(loaded===target) resolve();
            };

            img.onload = () => { frames[i] = img; done(); };
            img.onerror = done;
        }
    });
}

function loadAllFrames() {
    // "Smart Chase" Loader
    // Instead of a simple loop, this function constantly checks 'loadHead'
    // 'loadHead' is updated by the scroll position.
    
    const MAX_CONCURRENT = 10; 
    let activeRequests = 0;

    const processQueue = () => {
        // 1. Priority: Load around the 'loadHead' (Current Scroll Position)
        // We try to load loadHead, loadHead+1, etc.
        
        if (activeRequests >= MAX_CONCURRENT) return;

        // Find the next needed frame starting from loadHead
        let target = -1;
        
        // Look forward from loadHead for 200 frames (User is scrolling down usually)
        for (let i = 0; i < 200; i++) {
            let idx = loadHead + i;
            if (idx <= USE_FRAMES && !frames[idx]) {
                target = idx;
                break;
            }
        }
        
        // If immediate future is loaded, look further ahead linearly?
        // Or look backward slightly (if user scrolled up)
        if (target === -1) {
             for (let i = 1; i < 50; i++) {
                let idx = loadHead - i;
                if (idx > 0 && !frames[idx]) {
                    target = idx;
                    break;
                }
             }
        }
        
        // If still nothing around us, scan linearly from 1 to fill gaps (Backfill)
        if (target === -1) {
            for (let i = 1; i <= USE_FRAMES; i++) {
                if (!frames[i]) {
                    target = i;
                    break;
                }
            }
        }

        // If absolutely everything is loaded, stop.
        if (target === -1) return;

        // Start Load
        activeRequests++;
        const idx = target;
        
        const img = new Image();
        frames[idx] = img; // Occupy the slot immediately
        
        img.src = getFramePath(idx);
        
        const onDone = () => {
            activeRequests--;
            processQueue(); // Trigger next
        };

        if ('decode' in img) {
            img.decode().then(onDone).catch(onDone);
        } else {
            img.onload = onDone;
            img.onerror = onDone;
        }
        
        // Recursively try to fill more slots if we have concurrency budget
        processQueue();
    };

    // Kick off multiple threads
    for(let i=0; i<MAX_CONCURRENT; i++) processQueue();
}

// --- Render Logic ---
function renderFrame(index) {
    index = Math.max(1, Math.min(index, USE_FRAMES));
    lastRenderedFrame = index;

    const img = frames[index];
    const buffOverlay = $('#buffering-overlay');
    
    const draw = (image) => {
        const cw = canvas.width;
        const ch = canvas.height;
        const iw = image.width;
        const ih = image.height;
        const scale = Math.max(cw / iw, ch / ih);
        const x = (cw - iw * scale) / 2;
        const y = (ch - ih * scale) / 2;
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(image, x, y, iw * scale, ih * scale);
        
        // Hide Buffer when drawn
        if(buffOverlay && !buffOverlay.classList.contains('hidden')) {
            buffOverlay.classList.add('hidden');
        }
    }

    // Check if ready (Must check complete property carefully with delays)
    let isReady = false;
    if (img && (img.complete || img.decode)) { 
        if (img.naturalWidth > 0) isReady = true;
        else if (img.complete) isReady = true;
    }
    
    if (isReady) { 
         draw(img);
    } else {
        // Frame MISSING -> Buffering State
        if(buffOverlay) buffOverlay.classList.remove('hidden');
        
        // Aggressive Fallback to keep visual continuity while buffering
        let fallback = null;
        for(let i=index-1; i > Math.max(0, index - 50); i--) {
            if(frames[i] && frames[i].complete && frames[i].naturalWidth > 0) { fallback = frames[i]; break; }
        }
        if(fallback) draw(fallback); // Draw old frame but keep spinner visible
        
        // FORCE Priority Load of this specific frame
        // We bypass the queue and load immediately
        if (!frames[index]) { 
            const newImg = new Image();
            frames[index] = newImg; // Reserve spot
            newImg.src = getFramePath(index);
            
            const onPriorityLoad = () => {
                if (Math.abs(lastRenderedFrame - index) < 2) {
                    renderFrame(index); 
                }
            };
            newImg.onload = onPriorityLoad;
        }
    }
}


// --- Scroll & Animation Logic ---
function initScrollAnimations() {
    gsap.registerPlugin(ScrollTrigger);

    const playhead = { frame: 1 };

    gsap.to(playhead, {
        frame: USE_FRAMES, 
        ease: "none",
        scrollTrigger: {
            trigger: "#scroll-spacer",
            start: "top top",
            end: "bottom bottom",
            scrub: 0.1, 
            onUpdate: () => {
                const f = Math.round(playhead.frame);
                
                // Smart Loader Update: Move the loading cursor to where the user is!
                loadHead = f;
                
                if (f !== lastRenderedFrame) {
                    requestAnimationFrame(() => renderFrame(f));
                    updateDebugInfo(f / USE_FRAMES);
                }
            }
        }
    });

    gsap.to('#hero-title', {
        opacity: 0,
        scrollTrigger: {
            trigger: "#scroll-spacer",
            start: "top top",
            end: "1% top",
            scrub: true
        }
    });
    
    gsap.fromTo('#end-page', 
        { opacity: 0, pointerEvents: 'none' },
        { 
            opacity: 1, 
            pointerEvents: 'all',
            scrollTrigger: {
                trigger: "#scroll-spacer",
                start: "99% top",
                end: "bottom bottom",
                scrub: true
            }
        }
    );

    setupCardAnimations();
}

function setupCardAnimations() {
    const cards = [
        { id: '#card-hours-rates', start: 0.10, end: 0.25 },
        { id: '#card-location',    start: 0.35, end: 0.50 },
        { id: '#card-history',     start: 0.60, end: 0.75 },
        { id: '#card-about',       start: 0.85, end: 0.95 }
    ];

    cards.forEach(cardConf => {
        ScrollTrigger.create({
            trigger: "#scroll-spacer",
            start: `${cardConf.start * 100}% top`,
            end: `${cardConf.end * 100}% top`,
            onEnter: () => animateCardIn(cardConf.id),
            onLeave: () => animateCardOut(cardConf.id),
            onEnterBack: () => animateCardIn(cardConf.id),
            onLeaveBack: () => animateCardOut(cardConf.id)
        });
    });
}

function animateCardIn(id) {
    gsap.to(id, { opacity: 1, y: 0, duration: 0.5, overwrite: true });
}

function animateCardOut(id) {
    gsap.to(id, { opacity: 0, y: 50, duration: 0.5, overwrite: true });
}

// --- Status Logic (Timezone Aware) ---
function initStatusWidget() {
    // Helper to get time in Clarence-Rockland (America/Toronto)
    const getLocalTime = () => {
        const d = new Date();
        const options = { 
            timeZone: 'America/Toronto', 
            hour: 'numeric', 
            minute: 'numeric', 
            second: 'numeric',
            hour12: false,
            month: 'numeric',
            day: 'numeric',
            weekday: 'short'
        };
        
        const formatter = new Intl.DateTimeFormat('en-US', options);
        const parts = formatter.formatToParts(d);
        
        const getPart = (name) => parts.find(p => p.type === name).value;
        
        return {
            hour: parseInt(getPart('hour')),
            minute: parseInt(getPart('minute')),
            day: parseInt(getPart('day')),
            month: parseInt(getPart('month')), // 1-12 based on formatter
            weekday: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(getPart('weekday'))
        };
    };

    const local = getLocalTime();
    const { hour, day, month, weekday } = local;

    const statusEl = $('#status-widget');
    const topWarningEl = $('#top-warning-bar');
    
    // --- New Logic for Complex Season Handling ---
    // Inputs: 
    // SCHEDULE.seasonStart {month, day} (0,0 if unknown)
    // SCHEDULE.seasonEnd {month, day} (0,0 if unknown)
    // Current Date: month (1-12), day
    
    // Default Approximations (Fallback if 0,0)
    const APPROX_START_MONTH = 4; // April
    const APPROX_END_MONTH = 12;  // Dec
    
    // Determine "Is Closed For Season?"
    // We need to handle year wrap (e.g. closing in Jan).
    // Simplest approach for this specific ferry:
    // It is generally OPEN from April to Dec.
    // It is generally CLOSED from Jan to March.
    
    let isSeasonClosed = false;
    let warningMessageEn = "";
    let warningMessageFr = "";
    let showWarning = false;
    
    // 1. Determine Status based on Known/Unknown dates
    
    // Check Start Date (Opening)
    let startM = SCHEDULE.seasonStart.month || APPROX_START_MONTH;
    let startD = SCHEDULE.seasonStart.day || 1; // Default to 1st if unknown
    
    // Check End Date (Closing)
    let endM = SCHEDULE.seasonEnd.month || APPROX_END_MONTH;
    let endD = SCHEDULE.seasonEnd.day || 31; // Default to end of month if unknown
    
    // Logic for "Am I in the closed period?"
    
    if (month < 4) {
        // Jan, Feb, Mar - Always Closed unless... specific extension?
        // If End is Jan, we might be open in Jan.
        if (SCHEDULE.seasonEnd.month === 1 && month === 1 && day < SCHEDULE.seasonEnd.day) {
             isSeasonClosed = false; // Extended season into Jan
        } else {
             isSeasonClosed = true;
        }
    } else if (month === 4) {
        // April
        if (SCHEDULE.seasonStart.month === 4 && SCHEDULE.seasonStart.day !== 0) {
            if (day < SCHEDULE.seasonStart.day) isSeasonClosed = true;
        } else if (SCHEDULE.seasonStart.month === 0) {
            // Unknown start in April - Assume Open
            isSeasonClosed = false; 
        } else if (SCHEDULE.seasonStart.month > 4) {
             isSeasonClosed = true; // Start is later (e.g. May)
        }
    } else if (month > 4 && month < 11) {
        // May - Oct: Always Open
        isSeasonClosed = false;
    } else if (month >= 11) {
        // Nov, Dec
        // Check End Date
        if (SCHEDULE.seasonEnd.month !== 0) {
             // We have a known end date
             if (month > SCHEDULE.seasonEnd.month) isSeasonClosed = true;
             else if (month === SCHEDULE.seasonEnd.month && day >= SCHEDULE.seasonEnd.day) isSeasonClosed = true;
        } else {
             // Unknown end date.
             // Nov is Open.
             // Dec? "Usually mid-dec".
             // Let's assume Open but show Warning.
             isSeasonClosed = false;
        }
    }

    // --- Warning Message Logic ---
    
    const monthNamesEn = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const monthNamesFr = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

    if (isSeasonClosed) {
        // Case: Closed for Season
        showWarning = true;
        
        // Check if we have a known Start Date for NEXT season
        if (SCHEDULE.seasonStart.month !== 0 && SCHEDULE.seasonStart.day !== 0) {
             let mName = monthNamesEn[SCHEDULE.seasonStart.month];
             let mNameFr = monthNamesFr[SCHEDULE.seasonStart.month];
             warningMessageEn = `SEASONAL REOPENING WILL BE ON ${mName} ${SCHEDULE.seasonStart.day}`;
             warningMessageFr = `LA RÉOUVERTURE SAISONNIÈRE SERA LE ${SCHEDULE.seasonStart.day} ${mNameFr.toUpperCase()}`;
        } else {
             // Unknown Start
             warningMessageEn = "SEASONAL REOPENING IS USUALLY AROUND EARLY APRIL";
             warningMessageFr = "LA RÉOUVERTURE SAISONNIÈRE EST GÉNÉRALEMENT VERS LE DÉBUT D'AVRIL";
        }
    } else {
        // Case: Open, but might need Warning (Nov 15+)
        
        let needsWarning = false;
        if (month === 11 && day >= 15) needsWarning = true;
        if (month === 12) needsWarning = true;
        if (month === 1) needsWarning = true; 
        
        if (needsWarning) {
            showWarning = true;
            
            if (SCHEDULE.seasonEnd.month !== 0 && SCHEDULE.seasonEnd.day !== 0) {
                // Known End Date
                let mName = monthNamesEn[SCHEDULE.seasonEnd.month];
                let mNameFr = monthNamesFr[SCHEDULE.seasonEnd.month];
                warningMessageEn = `SEASONAL CLOSURE WILL BE ON ${mName} ${SCHEDULE.seasonEnd.day}`;
                warningMessageFr = `LA FERMETURE SAISONNIÈRE SERA LE ${SCHEDULE.seasonEnd.day} ${mNameFr.toUpperCase()}`;
            } else {
                // Unknown End Date
                warningMessageEn = "SEASONAL CLOSURE IS USUALLY AROUND MID DECEMBER";
                warningMessageFr = "LA FERMETURE SAISONNIÈRE EST GÉNÉRALEMENT VERS LA MI-DÉCEMBRE";
            }
        }
    }
    
    // Apply UI
    if (topWarningEl) {
        const warningText = topWarningEl.querySelector('.warning-text');
        if (showWarning) {
            topWarningEl.style.display = 'block';
            document.body.classList.add('has-warning');
            if (warningText) {
                warningText.textContent = currentLanguage === 'en' ? warningMessageEn : warningMessageFr;
            }
        } else {
            topWarningEl.style.display = 'none';
            document.body.classList.remove('has-warning');
        }
    }
    
    if (isSeasonClosed) {
        setStatus(false, 
            currentLanguage === 'en' ? 'CLOSED' : 'FERMÉ',
            currentLanguage === 'en' ? 'Season Closed' : 'Saison fermée'
        );
        return;
    }

    // Daily Logic using SCHEDULE config
    const todaySched = SCHEDULE.weekly[weekday];
    const openHour = todaySched.open;
    const closeHour = todaySched.close;
    
    let isOpen = false;
    if (hour >= openHour && hour < closeHour) isOpen = true;

    let subtext = '';
    
    // Special "Day Before Closing" Logic
    let isLastDay = false;
    if (SCHEDULE.seasonEnd.month !== 0) {
         if (month === SCHEDULE.seasonEnd.month && day === (SCHEDULE.seasonEnd.day - 1)) {
             isLastDay = true;
         }
    }

    if (isOpen) {
        subtext = currentLanguage === 'en' ? `Closes at ${closeHour}:00` : `Ferme à ${closeHour}h00`;
        if (isLastDay) {
            subtext += currentLanguage === 'en' ? " For The Season" : " pour la saison";
        }
    } else {
        // Determine Next Open Slot
        let nextOpen = openHour;
        let dayLabel = currentLanguage === 'en' ? 'tomorrow' : 'demain';
        
        if (hour < openHour) {
            dayLabel = currentLanguage === 'en' ? 'today' : "aujourd'hui";
        } else {
            if (isLastDay) {
                 setStatus(false, 
                    currentLanguage === 'en' ? 'CLOSED' : 'FERMÉ',
                    currentLanguage === 'en' ? 'Closed for the season' : 'Fermé pour la saison'
                );
                return;
            }
            
            let nextDayIndex = (weekday + 1) % 7;
            nextOpen = SCHEDULE.weekly[nextDayIndex].open;
        }
        
        subtext = currentLanguage === 'en' 
            ? `Opens ${dayLabel} at ${nextOpen}:00 am` 
            : `Ouvre ${dayLabel} à ${nextOpen}h00`;
    }

    setStatus(isOpen, 
        isOpen ? (currentLanguage === 'en' ? 'OPEN' : 'OUVERT') : (currentLanguage === 'en' ? 'CLOSED' : 'FERMÉ'),
        subtext
    );
}

function setStatus(isOpen, mainText, subText) {
    const widget = $('#status-widget');
    const indicator = $('#status-indicator');
    const textMain = $('#status-text-main');
    const textSub = $('#status-text-sub');

    if (textMain.textContent === mainText && textSub.textContent === subText) return;

    textMain.textContent = mainText;
    textSub.textContent = subText;

    if (isOpen) {
        widget.classList.remove('closed');
        widget.classList.add('open');
        indicator.style.background = '#4caf50'; 
    } else {
        widget.classList.remove('open');
        widget.classList.add('closed');
        indicator.style.background = '#ff3b30'; 
    }
}

function initLanguage() {
    const btn = $('#lang-toggle');
    btn.addEventListener('click', () => {
        currentLanguage = currentLanguage === 'en' ? 'fr' : 'en';
        btn.textContent = currentLanguage === 'en' ? 'FR' : 'EN';
        updateLanguage();
        updateHoursCard(); 
    });
}

function updateLanguage() {
    $$('.card-content').forEach(el => {
        el.style.display = el.dataset.lang === currentLanguage ? 'block' : 'none';
    });
    initStatusWidget();
}

function updateDebugInfo(progress) {
    // Optional debug hook
}
