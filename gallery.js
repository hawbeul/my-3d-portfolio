import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInWithCustomToken, signInAnonymously, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, onSnapshot, collection, addDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { setLight, setStages, youtubeId, parseSpecs } from "./stage.js";
import { SAMPLE_PROJECT } from "./sample.js";

const appId = typeof __app_id !== 'undefined' ? __app_id : 'demo-portfolio';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {
    apiKey: "AIzaSyD5962YmOqUSgYDM01ek6w2bW6YaTQ5Gi8",
    authDomain: "dportfoilopage.firebaseapp.com",
    projectId: "dportfoilopage",
    storageBucket: "dportfoilopage.firebasestorage.app",
    messagingSenderId: "664988271909",
    appId: "1:664988271909:web:6fbc51b76750270c1046cc",
    measurementId: "G-W457S6FRLE"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

const STAGES = [
    { key: 'clay', en: 'Clay', ko: '클레이' },
    { key: 'wire', en: 'Wireframe', ko: '와이어프레임' },
    { key: 'texture', en: 'Texture', ko: '텍스처' },
    { key: 'final', en: 'Final', ko: '최종' }
];
// 저장 항목 이름과 관리자 창 입력칸
const PROJECT_FIELDS = {
    category: 'project-category-input', title: 'project-title-input', mainImg: 'project-mainimg-input',
    description: 'project-desc-input', descriptionKo: 'project-desc-ko-input',
    specs: 'project-specs-input', specsKo: 'project-specs-ko-input',
    normalImg: 'project-normal-input', videoUrl: 'project-video-input'
};

let isAdmin = false;
let globalProjects = {};
let profile = null;
let currentOpenProjectId = null;
let viewer = null;      // 열려 있는 확대 뷰어
let listScroll = 0;     // 작품을 열기 전 목록의 스크롤 위치
let viewTimer;
let unsubscribeProjects = null;
let unsubscribeProfile = null;

// 다국어 글로벌 변수 설정 및 초기화
window.isKorean = localStorage.getItem('lang') === 'ko';
if (window.isKorean) document.body.classList.add('ko');

// 다국어 토글 함수
window.toggleLanguage = function() {
    window.isKorean = !window.isKorean;
    if (window.isKorean) {
        document.body.classList.add('ko');
        localStorage.setItem('lang', 'ko');
    } else {
        document.body.classList.remove('ko');
        localStorage.setItem('lang', 'en');
    }
    renderProjectsUI(); // 언어 변경 시 갤러리 텍스트 재렌더링
    populateProjectView(currentOpenProjectId);
};

function localizedDescription(project) {
    return (window.isKorean && project.descriptionKo) || project.description || '';
}

let mainView, projectView;

document.addEventListener('DOMContentLoaded', () => {
    mainView = document.getElementById('main-view');
    projectView = document.getElementById('project-view');
    init();
});

async function init() {
    try {
        if (typeof __initial_auth_token !== 'undefined') {
            await signInWithCustomToken(auth, __initial_auth_token);
        } else {
            await signInAnonymously(auth);
        }
    } catch (e) {
        console.error("Auth init failed:", e);
    }
}

onAuthStateChanged(auth, async (user) => {
    if (user) {
        await checkAdminStatus(user);
        startListeners();
    } else {
        isAdmin = false;
        updateAdminUI();
        stopListeners();
    }
});

async function checkAdminStatus(user) {
    try {
        const adminRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', 'admin');
        const adminSnap = await getDoc(adminRef);
        if (adminSnap.exists()) {
            isAdmin = (adminSnap.data().uid === user.uid);
        } else {
            isAdmin = false;
        }
        updateAdminUI();
    } catch (e) {
        console.error("Admin check failed", e);
    }
}

window.handleAdminLogin = async () => {
    const provider = new GoogleAuthProvider();
    let resultUser = auth.currentUser;
    try {
        const result = await signInWithPopup(auth, provider);
        resultUser = result.user;
    } catch (popupErr) {
        console.warn("Popup blocked or cancelled.");
    }

    if(!resultUser) return;

    try {
        const adminRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', 'admin');
        const adminSnap = await getDoc(adminRef);
        
        // 관리자 문서는 Firebase 콘솔에서만 등록한다
        isAdmin = adminSnap.exists() && adminSnap.data().uid === resultUser.uid;
        if (!isAdmin) window.showMessage(window.isKorean ? "접근 거부" : "Access Denied", window.isKorean ? "관리자 권한이 없습니다." : "Not authorized.");
        else window.showMessage(window.isKorean ? "환영합니다" : "Welcome Back", window.isKorean ? "관리자 모드가 활성화되었습니다." : "Admin mode activated.");
        updateAdminUI();
    } catch (e) {
        console.error("Admin verification failed:", e);
    }
};

window.handleAdminLogout = async () => {
    await signOut(auth);
    window.showMessage(window.isKorean ? "로그아웃" : "Logged Out", window.isKorean ? "관리자 모드를 종료했습니다." : "You have exited admin mode.");
    init();
};

function updateAdminUI() {
    document.getElementById('admin-login-btn').classList.toggle('hidden', isAdmin);
    document.getElementById('admin-logout-btn').classList.toggle('hidden', !isAdmin);
    document.getElementById('admin-profile-edit').classList.toggle('hidden', !isAdmin);
    document.getElementById('admin-cover-edit').classList.toggle('hidden', !isAdmin);
    document.getElementById('admin-add-project').classList.toggle('hidden', !isAdmin);
    
    const pvEditBtn = document.getElementById('pv-admin-edit');
    if(pvEditBtn) pvEditBtn.classList.toggle('hidden', !isAdmin);
    
    renderProjectsUI();
}

function startListeners() {
    const profileRef = doc(db, 'artifacts', appId, 'public', 'data', 'profile', 'main');
    unsubscribeProfile = onSnapshot(profileRef, (snap) => {
        profile = snap.data() || {};
        if(profile.photoUrl) document.querySelectorAll('.profile-photo').forEach(img => { img.src = profile.photoUrl; });
        renderCover();
    });

    const projectsCol = collection(db, 'artifacts', appId, 'public', 'data', 'portfolio');
    unsubscribeProjects = onSnapshot(projectsCol, (snapshot) => {
        const projects = { [SAMPLE_PROJECT.id]: SAMPLE_PROJECT };
        snapshot.forEach(doc => { projects[doc.id] = { ...projects[doc.id], id: doc.id, ...doc.data() }; });
        const projectsArray = Object.values(projects).filter(p => !p.deleted);

        projectsArray.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        globalProjects = {};
        projectsArray.forEach(p => globalProjects[p.id] = p);

        renderCover();
        
        renderProjectsUI();
        
        if (currentOpenProjectId && globalProjects[currentOpenProjectId]) {
            populateProjectView(currentOpenProjectId);
        } else if (currentOpenProjectId && !globalProjects[currentOpenProjectId]) {
            window.closeProject();
        } else if (globalProjects[history.state?.project]) {
            showProject(history.state.project); // 상세 화면에서 새로고침한 경우
        }
    });
}

function renderCover() {
    if (!profile) return; // 배너 지정 여부를 알기 전에 다른 이미지가 잠깐 보이는 것을 막음
    const url = profile.bannerUrl || Object.values(globalProjects).find(p => p.mainImg)?.mainImg;
    if (url) document.getElementById('cover').src = url;
}

function stopListeners() {
    if (unsubscribeProfile) unsubscribeProfile();
    if (unsubscribeProjects) unsubscribeProjects();
    globalProjects = {};
    renderProjectsUI();
}

// GitHub 파일 페이지 주소(blob)는 이미지가 아니므로 원본 이미지 주소로 바꾼다
function toImageUrl(input) {
    return input.trim().replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//, 'https://raw.githubusercontent.com/$1/');
}

function renderProjectsUI() {
    const container = document.getElementById('portfolio-grid');
    if (!container) return;
    
    container.innerHTML = '';
    const projectsArray = Object.values(globalProjects);
    
    if (projectsArray.length === 0) {
        const emptyTxt = window.isKorean ? "등록된 프로젝트가 없습니다." : "No projects found.";
        container.innerHTML = `<p class="py-10">${emptyTxt}</p>`;
        return;
    }

    container.innerHTML = projectsArray.map(projectCard).join('');
}

function projectCard(data) {
    const adminControls = isAdmin ? `
        <div class="absolute top-3 right-3 z-10 flex gap-2">
            <button onclick="event.stopPropagation(); window.openEditProject('${data.id}')" class="btn"><iconify-icon icon="lucide:pencil" aria-hidden="true"></iconify-icon>${window.isKorean ? "수정" : "Edit"}</button>
            <button onclick="event.stopPropagation(); window.deleteProject('${data.id}')" class="btn btn-danger"><iconify-icon icon="lucide:trash-2" aria-hidden="true"></iconify-icon>${window.isKorean ? "삭제" : "Delete"}</button>
        </div>
    ` : '';

    return `
        <article onclick="window.openProject('${data.id}')" class="work studio">
            ${adminControls}
            <img src="${data.mainImg || 'https://placehold.co/800x800/202024/bebec2?text=No+Image'}" alt="">
            <div class="work-info">
                <button class="block text-left text-lg font-semibold text-bright leading-snug">${data.title}</button>
                <p class="text-sm">${data.category || 'Portfolio Piece'}</p>
                <div class="work-more"><div class="overflow-hidden">
                    <p class="text-sm line-clamp-2">${localizedDescription(data)}</p>
                    <p class="mt-2 flex items-center gap-1.5 text-sm font-semibold text-brand"><iconify-icon icon="lucide:eye" aria-hidden="true"></iconify-icon>${window.isKorean ? "자세히 보기" : "View details"}</p>
                </div></div>
            </div>
        </article>
    `;
}

window.navigateSection = function(e, targetId) {
    e.preventDefault();
    if (projectView.classList.contains('view-active')) window.closeProject(() => { document.getElementById(targetId).scrollIntoView(); });
    else document.getElementById(targetId).scrollIntoView();
};

window.navigateHome = function(e) {
    e.preventDefault();
    if (projectView.classList.contains('view-active')) window.closeProject(() => window.scrollTo(0, 0));
    else window.scrollTo(0, 0);
};

function populateProjectView(projectId) {
    const data = globalProjects[projectId];
    if (!data) return;

    document.getElementById('pv-category').textContent = data.category || 'Category';
    document.getElementById('pv-title').textContent = data.title || 'Untitled';
    document.getElementById('pv-desc').textContent = localizedDescription(data);
    document.getElementById('pv-main-img').src = data.mainImg || '';

    document.getElementById('pv-more').innerHTML = Object.values(globalProjects).filter(p => p.id !== projectId).map(projectCard).join('');

    setLight(data.normalImg);
    setStages(STAGES.map(({ key, en, ko }) => ({ url: data.stages?.[key], en, ko })).filter(stage => stage.url));
    renderVideo(youtubeId(data.videoUrl));
    renderSpecs((window.isKorean && data.specsKo) || data.specs);

    const galleryContainer = document.getElementById('pv-gallery');
    galleryContainer.innerHTML = ''; 
    if (data.gallery && Array.isArray(data.gallery)) {
        data.gallery.forEach(img => {
            if(!img.url) return;
            galleryContainer.innerHTML += `
                <figure>
                    <button class="zoomable studio"><img src="${img.url}" alt="${img.caption}" class="block max-w-full mx-auto"><iconify-icon icon="lucide:maximize-2" aria-hidden="true"></iconify-icon></button>
                    <figcaption class="mt-2.5">${img.caption || ''}</figcaption>
                </figure>
            `;
        });
    }
}

function renderVideo(id) {
    const container = document.getElementById('pv-video');
    if ((container.dataset.id || '') === id) return; // 언어를 바꿔도 재생이 끊기지 않게 함
    container.dataset.id = id;
    container.innerHTML = id && `<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="Turntable" loading="lazy" allow="fullscreen; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" class="w-full aspect-video rounded-xl bg-panel"></iframe>`;
}

function renderSpecs(text) {
    document.getElementById('pv-specs').replaceChildren(...parseSpecs(text).map(([name, value]) => {
        const row = document.createElement('div');
        row.className = 'flex justify-between gap-6 py-2.5 border-b border-line';
        row.innerHTML = '<dt class="shrink-0"></dt><dd class="text-right font-semibold text-bright"></dd>';
        row.firstChild.textContent = name;
        row.lastChild.textContent = value;
        return row;
    }));
}

// 작품 이미지를 누르면 전체 화면 확대 뷰어(PhotoSwipe)로 연다
document.getElementById('project-view').addEventListener('click', async (e) => {
    const clicked = e.target.closest('.zoomable')?.querySelector('img');
    if (!clicked?.naturalWidth) return;

    const images = [...document.querySelectorAll('.zoomable img')].filter(img => img.naturalWidth);
    try {
        const { default: PhotoSwipe } = await import('https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/photoswipe.esm.min.js');
        if (viewer || !currentOpenProjectId) return; // 불러오는 동안 이미 열렸거나 작품을 닫은 경우
        viewer = new PhotoSwipe({
            dataSource: images.map(img => ({ src: img.src, width: img.naturalWidth, height: img.naturalHeight, alt: img.alt })),
            index: images.indexOf(clicked),
            showHideAnimationType: 'fade',
            bgOpacity: 0.95
        });
        viewer.on('close', () => {
            viewer = null;
            if (history.state?.viewer) history.back();
        });
        viewer.init();
        history.pushState({ project: currentOpenProjectId, viewer: true }, ''); // 뒤로 가기로 뷰어만 닫히게 한다
    } catch (err) {
        console.error("Image viewer failed", err);
        window.open(clicked.src, '_blank', 'noopener');
    }
});

window.openProject = function(projectId) {
    listScroll = scrollY;
    history.scrollRestoration = 'manual'; // 화면이 바뀌기 전에 브라우저가 먼저 스크롤을 옮기지 않게 한다
    history.pushState({ project: projectId }, '');
    showProject(projectId);
};

window.closeProject = function(callback) {
    history.go(history.state?.viewer ? -2 : -1);
    hideProject(callback);
};

// 뒤로 가기와 앞으로 가기
window.addEventListener('popstate', ({ state }) => {
    if (!state?.viewer) viewer?.close();
    if (state?.project === currentOpenProjectId) return;
    if (globalProjects[state?.project]) showProject(state.project);
    else if (currentOpenProjectId) hideProject();
});

function showProject(projectId) {
    currentOpenProjectId = projectId;
    populateProjectView(projectId);
    mainView.classList.remove('view-active');
    mainView.classList.add('view-hidden');
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        projectView.classList.remove('view-hidden');
        projectView.classList.add('view-active');
    }, 400); 
}

function hideProject(callback) {
    currentOpenProjectId = null;
    projectView.classList.remove('view-active');
    projectView.classList.add('view-hidden');
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => {
        setLight();
        renderVideo('');
        mainView.classList.remove('view-hidden');
        mainView.classList.add('view-active');
        if(callback && typeof callback === 'function') callback();
        else if (listScroll) window.scrollTo({ top: listScroll, behavior: 'instant' });
        else document.getElementById('portfolio').scrollIntoView({ behavior: 'instant' });
    }, 400);
}

window.openModal = function(modalId) {
    document.getElementById('modal-backdrop').classList.remove('hidden');
    document.getElementById('modal-backdrop').classList.add('flex');
    ['alert-modal', 'confirm-modal', 'profile-modal', 'project-modal'].forEach(id => {
        document.getElementById(id).classList.add('hidden');
    });
    document.getElementById(modalId).classList.remove('hidden');
    setTimeout(() => { document.getElementById('modal-backdrop').style.opacity = '1'; }, 10);
};

window.closeModals = function() {
    document.getElementById('modal-backdrop').style.opacity = '0';
    setTimeout(() => {
        document.getElementById('modal-backdrop').classList.add('hidden');
        document.getElementById('modal-backdrop').classList.remove('flex');
    }, 300);
};

window.showMessage = function(title, message) {
    document.getElementById('alert-title').textContent = title;
    document.getElementById('alert-message').textContent = message;
    window.openModal('alert-modal');
};

window.showConfirm = function(message, onConfirm) {
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-btn').onclick = () => {
        window.closeModals();
        onConfirm();
    };
    window.openModal('confirm-modal');
};

window.openProfileModal = function() {
    document.getElementById('profile-url-input').value = profile?.photoUrl || '';
    document.getElementById('banner-url-input').value = profile?.bannerUrl || '';
    window.openModal('profile-modal');
};

window.saveProfile = async function() {
    if (!auth.currentUser || !isAdmin) return;
    
    const photoUrl = toImageUrl(document.getElementById('profile-url-input').value);
    const bannerUrl = toImageUrl(document.getElementById('banner-url-input').value);

    const btn = document.getElementById('save-profile-btn');
    btn.textContent = window.isKorean ? "저장 중..." : "Saving...";
    btn.disabled = true;

    try {
        const profileRef = doc(db, 'artifacts', appId, 'public', 'data', 'profile', 'main');
        await setDoc(profileRef, { bannerUrl, ...(photoUrl && { photoUrl }) }, { merge: true });
        
        window.closeModals();
    } catch(e) {
        console.error("Save profile error", e);
        window.showMessage(window.isKorean ? "오류" : "Error", window.isKorean ? "프로필을 저장할 수 없습니다." : "Could not save the profile.");
    } finally {
        btn.textContent = window.isKorean ? "저장" : "Save";
        btn.disabled = false;
    }
};

window.editCurrentProject = function() {
    if(currentOpenProjectId) window.openEditProject(currentOpenProjectId);
};

window.openEditProject = function(projectId) {
    if (!isAdmin) return;
    
    const isEdit = !!projectId;
    const txtEdit = window.isKorean ? "프로젝트 수정" : "Edit Project";
    const txtNew = window.isKorean ? "새 프로젝트 추가" : "Add New Project";
    
    document.getElementById('project-modal-title').textContent = isEdit ? txtEdit : txtNew;
    document.getElementById('project-id-input').value = projectId || "";
    document.getElementById('gallery-fields-container').innerHTML = '';
    
    const p = globalProjects[projectId] || {};
    Object.entries(PROJECT_FIELDS).forEach(([key, inputId]) => { document.getElementById(inputId).value = p[key] || ''; });
    STAGES.forEach(({ key }) => { document.getElementById(`project-stage-${key}`).value = p.stages?.[key] || ''; });
    (p.gallery || [{}]).forEach(g => window.addGalleryField(g.url, g.caption));

    window.openModal('project-modal');
};

window.addGalleryField = function(url = '', caption = '') {
    const container = document.getElementById('gallery-fields-container');
    const div = document.createElement('div');
    div.className = 'flex flex-col sm:flex-row gap-2 p-3 bg-panel rounded-lg';

    const urlPlace = window.isKorean ? "이미지 주소 (GitHub)" : "Image URL (GitHub)";
    const capPlace = window.isKorean ? "설명 (예: 정면 샷)" : "Caption (e.g. Front view)";

    div.innerHTML = `
        <input type="text" placeholder="${urlPlace}" aria-label="${urlPlace}" class="gallery-url field sm:!w-1/2">
        <div class="w-full sm:w-1/2 flex gap-2">
            <input type="text" placeholder="${capPlace}" aria-label="${capPlace}" class="gallery-cap field">
            <button type="button" onclick="this.parentElement.parentElement.remove()" class="btn shrink-0"><iconify-icon icon="lucide:trash-2" aria-hidden="true"></iconify-icon>${window.isKorean ? "삭제" : "Remove"}</button>
        </div>
    `;
    div.querySelector('.gallery-url').value = url;
    div.querySelector('.gallery-cap').value = caption;
    container.appendChild(div);
};

// 입력창을 닫지 않고 잘못된 칸 옆에 안내를 띄워, 적던 내용이 사라지지 않게 함
function rejectField(input, message) {
    input.oninput = () => input.setCustomValidity('');
    input.setCustomValidity(message);
    input.reportValidity();
}

function imageLoads(url) {
    return new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = url;
    });
}

// 열리지 않는 이미지 주소나, 설명만 적고 주소를 비운 칸을 찾는다
async function findBadImageInput() {
    const rows = [...document.getElementById('gallery-fields-container').children];
    const noUrl = rows.find(row => row.querySelector('.gallery-cap').value.trim() && !row.querySelector('.gallery-url').value.trim());
    if (noUrl) return noUrl.querySelector('.gallery-url');

    const ids = [PROJECT_FIELDS.mainImg, PROJECT_FIELDS.normalImg, ...STAGES.map(({ key }) => `project-stage-${key}`)];
    const inputs = [...ids.map(id => document.getElementById(id)), ...rows.map(row => row.querySelector('.gallery-url'))].filter(input => input.value.trim());
    const loaded = await Promise.all(inputs.map(input => imageLoads(toImageUrl(input.value))));
    return inputs.find((_, i) => !loaded[i]);
}

window.saveProject = async function() {
    if (!auth.currentUser || !isAdmin) return;
    
    const id = document.getElementById('project-id-input').value;
    const values = Object.fromEntries(Object.entries(PROJECT_FIELDS).map(([key, inputId]) => [key, document.getElementById(inputId).value.trim()]));

    if (!values.title) return rejectField(document.getElementById(PROJECT_FIELDS.title), window.isKorean ? "프로젝트 제목은 필수입니다." : "Project title is required.");
    if (values.videoUrl && !youtubeId(values.videoUrl)) return rejectField(document.getElementById(PROJECT_FIELDS.videoUrl), window.isKorean ? "유튜브 영상 주소가 아닙니다." : "This is not a YouTube video URL.");

    const btn = document.getElementById('save-project-btn');
    btn.textContent = window.isKorean ? "저장 중..." : "Saving...";
    btn.disabled = true;

    try {
        const badImage = await findBadImageInput();
        if (badImage) return rejectField(badImage, window.isKorean ? "이미지를 불러올 수 없습니다. GitHub에 푸시한 이미지의 주소인지 확인해 주세요." : "This image could not be loaded. Check that the URL points to an image pushed to GitHub.");

        const gallery = [];
        const fields = document.getElementById('gallery-fields-container').children;
        
        for(let i=0; i<fields.length; i++) {
            const gUrl = toImageUrl(fields[i].querySelector('.gallery-url').value);
            const gCap = fields[i].querySelector('.gallery-cap').value.trim();
            if(gUrl) gallery.push({ url: gUrl, caption: gCap });
        }

        const projectData = {
            ...values,
            mainImg: toImageUrl(values.mainImg),
            normalImg: toImageUrl(values.normalImg),
            stages: Object.fromEntries(STAGES.map(({ key }) => [key, toImageUrl(document.getElementById(`project-stage-${key}`).value)])),
            gallery,
            updatedAt: Date.now()
        };

        if (id) {
            const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'portfolio', id);
            await setDoc(docRef, projectData, { merge: true });
        } else {
            projectData.createdAt = Date.now();
            const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'portfolio');
            await addDoc(colRef, projectData);
        }
        window.closeModals();
    } catch (e) {
        console.error("Save project error", e);
        window.showMessage(window.isKorean ? "오류" : "Error", window.isKorean ? "프로젝트를 저장할 수 없습니다." : "Could not save the project.");
    } finally {
        btn.textContent = window.isKorean ? "저장하기" : "Save Project";
        btn.disabled = false;
    }
};

window.deleteProject = function(projectId) {
    if (!isAdmin) return;
    const msg = window.isKorean ? "이 프로젝트를 영구적으로 삭제하시겠습니까?" : "Are you sure you want to permanently delete this project?";
    
    window.showConfirm(msg, async () => {
        try {
            const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'portfolio', projectId);
            // 샘플 카드는 코드에 들어 있으므로 삭제 표시를 저장해 숨긴다
            if (projectId === SAMPLE_PROJECT.id) await setDoc(docRef, { deleted: true }, { merge: true });
            else await deleteDoc(docRef);
            if(currentOpenProjectId === projectId) window.closeProject();
        } catch(e) {
            console.error("Delete error", e);
            window.showMessage(window.isKorean ? "오류" : "Error", window.isKorean ? "삭제 실패" : "Could not delete the project.");
        }
    });
};