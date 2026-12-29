(function () {
  'use strict';
  const token = location.hash.slice(1), box = document.querySelector('#survey');
  const language = document.querySelector('#switch');
  let mn = !navigator.language.toLowerCase().startsWith('en'), title = '', stage = 'loading';
  let score = null, topic = 'other', comment = '', error = '';
  const t = (en, mongol) => mn ? mongol : en;
  // A random id for this form only, including retries. No cookies or device identifier.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const nonce = Array.from(bytes, (b, i) => ([4,6,8,10].includes(i) ? '-' : '') +
    b.toString(16).padStart(2, '0')).join('');

  async function request(action, data = {}) {
    const result = await fetch('/api/action', {
      method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'same-origin',
      headers: {'Content-Type':'application/json'}, body: JSON.stringify({action, token, ...data})
    });
    if (!result.ok) throw result.status;
    return result.json();
  }
  async function load() {
    stage = 'loading';
    draw();
    try {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw 404;
      const result = await request('survey.info');
      title = result.title;
      stage = 'form';
    } catch (code) {
      stage = code === 404 ? 'closed' : 'offline';
    }
    draw();
  }
  function draw() {
    document.documentElement.lang = mn ? 'mn' : 'en';
    document.title = t('Customer feedback', 'Санал хүсэлт') + ' · Oyudent';
    language.textContent = t('Монгол', 'English');
    language.disabled = stage === 'sending';
    if (stage === 'loading') {
      box.textContent = t('Opening survey…', 'Судалгааг нээж байна…');
      return;
    }
    if (stage === 'closed' || stage === 'offline') {
      box.innerHTML = stage === 'closed'
        ? `<h1>${t('This survey is unavailable', 'Энэ судалгаа идэвхгүй байна')}</h1>
           <p>${t('Ask the organizer for a new link.', 'Зохион байгуулагчаас шинэ холбоос авна уу.')}</p>`
        : `<h1>${t('Unable to connect', 'Холбогдох боломжгүй байна')}</h1>
           <p>${t('Check your connection to the organizer’s network.', 'Зохион байгуулагчийн сүлжээнд холбогдсон эсэхээ шалгана уу.')}</p>
           <button>${t('Try again','Дахин оролдох')}</button>`;
      if (stage === 'offline') box.querySelector('button').onclick = load;
      return;
    }
    if (stage === 'sent') {
      box.innerHTML = `<div class="ovf-done">✓</div><h1>${t('Thank you!', 'Баярлалаа!')}</h1>
        <p>${t('Your feedback was received. You may close this page.', 'Таны санал хүсэлтийг хүлээн авлаа. Та хуудсыг хааж болно.')}</p>`;
      return;
    }
    const choices = {
      other: t('General / other','Ерөнхий / бусад'),
      course: t('Course or event','Сургалт, арга хэмжээ'),
      product: t('Product','Бүтээгдэхүүн'),
      service: t('Service','Үйлчилгээ'),
      value: t('Value for money','Үнэ, чанарын харьцаа')
    };
    box.innerHTML = `<small>${t('Customer feedback','Хэрэглэгчийн санал хүсэлт')}</small><h1></h1>
      <form><fieldset>
        <legend>${t('How likely are you to recommend this to someone else?', 'Та бусдад санал болгох магадлалаа хэдэн оноогоор үнэлэх вэ?')}</legend>
        <div class="ovf-scale">
        ${Array.from({length:11}, (_, i) => `<label><input type="radio" name="score" required value="${i}"
          ${score === i ? 'checked' : ''}><span>${i}</span></label>`).join('')}
        </div>
        <div class="ovf-ends"><span>0 · ${t('Not at all likely','Огт санал болгохгүй')}</span><span>10 · ${t('Extremely likely','Заавал санал болгоно')}</span></div>
      </fieldset>
      <label>${t('What is your feedback about?', 'Санал хүсэлтийн сэдэв')}
        <select name="topic">${Object.entries(choices).map(([k, v]) =>
          `<option value="${k}" ${k === topic ? 'selected' : ''}>${v}</option>`).join('')}</select>
      </label>
      <label>${t('What went well or could improve? (optional)', 'Юу таалагдсан бэ? Юуг сайжруулах вэ? (заавал биш)')}
        <textarea name="comment" maxlength="1200" rows="4" aria-describedby="privacy"></textarea>
      </label>
      <p id="privacy">${t('Your response goes to Oyudent’s CEO. Leave out names, contact details, and patient information.',
                           'Таны хариултыг Оюудентын гүйцэтгэх захирал хүлээн авна. Нэр, холбоо барих мэдээлэл, өвчтөний мэдээлэл бүү оруулаарай.')}</p>
      <p role="alert"></p><button type="submit">${t('Send feedback','Санал хүсэлт илгээх')}</button></form>`;
    box.querySelector('h1').textContent = title;
    const form = box.querySelector('form');
    form.elements.comment.value = comment;
    form.oninput = () => {
      score = form.elements.score.value === '' ? null : Number(form.elements.score.value);
      topic = form.elements.topic.value;
      comment = form.elements.comment.value;
    };
    if (error) box.querySelector('[role=alert]').textContent = error;
    form.onsubmit = async event => {
      event.preventDefault();
      if (stage !== 'form') return;
      form.oninput();
      stage = 'sending';
      language.disabled = true;
      Array.from(form.elements).forEach(el => { el.disabled = true; });
      form.querySelector('button').textContent = t('Sending…','Илгээж байна…');
      try {
        await request('survey.submit', {nonce,score,topic,comment});
        stage = 'sent';
        comment = '';
      } catch (code) {
        stage = code === 404 ? 'closed' : 'form';
        error = code === 429 ? t('Too many responses. Try again in 10 minutes.', '10 минутын дараа дахин оролдоно уу.')
          : t('Could not send. Please check your connection and try again.', 'Илгээж чадсангүй. Холболтоо шалгаад дахин оролдоно уу.');
      }
      draw();
    };
  }
  language.onclick = () => { mn = !mn; draw(); };
  window.addEventListener('hashchange', () => location.reload());
  load();
})();
