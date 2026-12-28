window.LS = {
  checkEmail: function (email) {
    return /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(String(email).trim());
  },
  checkPassword: function (pw) {
    if (pw.length < 6) return 'Password needs at least 6 characters.';
    if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) return 'Password needs a small letter and a capital letter.';
    return '';
  },
  cleanImage: async function (file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Only JPG, PNG or WebP pictures are allowed.');
    if (file.size > 15 * 1024 * 1024) throw new Error('Picture must be under 15MB.');
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.85));
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  }
};

(function lsFetch() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (url, options) {
    if (String(url).includes('api.cloudinary.com') && options && options.body instanceof FormData) {
      const file = options.body.get('file');
      if (file instanceof Blob && !file.type.startsWith('video/')) {
        options.body.set('file', await LS.cleanImage(file));
      }
    }
    return realFetch(url, options);
  };
})();
