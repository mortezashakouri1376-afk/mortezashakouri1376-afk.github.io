import type { WordCategoryId } from './types.ts';

export interface WordClueEntry {
  word: string;
  clues: string[];
  category: WordCategoryId;
}

export const WORD_CLUE_ENTRIES: WordClueEntry[] = [
  // General
  { word: 'پروانه', category: 'general', clues: ['موجودی که قبل از پرواز در پیله می‌خوابد', 'با بال‌های رنگی دور گل‌ها می‌چرخد'] },
  { word: 'فانوس', category: 'general', clues: ['چراغ قدیمی که شیشه دارد و دسته‌اش را می‌گیرند', 'در شب‌های بی‌برق یا کافه‌های سنتی نور گرم می‌دهد'] },
  { word: 'مهتاب', category: 'general', clues: ['نور نقره‌ای آسمان در نیمه‌شب', 'روشنایی آرامش‌بخشی که از خورشید نیست'] },
  { word: 'باران', category: 'general', clues: ['وقتی می‌آید همه دنبال چتر می‌گردند', 'بوی خاک نم‌خورده بعد از آمدنش بلند می‌شود'] },
  { word: 'آینه', category: 'general', clues: ['صبح‌ها قبل از بیرون رفتن تویش نگاه می‌کنی', 'چپ و راست تو را برعکس نشان می‌دهد'] },
  { word: 'پنجره', category: 'general', clues: ['دیوار را به خیابان و آسمان وصل می‌کند', 'پشتش پرده آویزان می‌کنند'] },
  { word: 'ساعت', category: 'general', clues: ['عقربه‌هایش هیچ‌وقت از دویدن خسته نمی‌شوند', 'هم روی دیوار است هم روی مچ دست'] },
  { word: 'خاطره', category: 'general', clues: ['چیزی که از گذشته فقط در ذهن می‌ماند', 'آلبوم عکس آن را زنده می‌کند'] },
  { word: 'قطب‌نما', category: 'general', clues: ['دوست صمیمی دریانوردها برای پیدا کردن شمال', 'سوزن مغناطیسی دارد'] },
  { word: 'چتر', category: 'general', clues: ['فقط روزهای خیس و ابری باز می‌شود', 'سقف کوچک دستی بالای سر'] },
  { word: 'کتابخانه', category: 'general', clues: ['جایی که همه باید آرام و بی‌صدا باشند', 'قفسه‌هایش پر از قصه و دانش است'] },
  { word: 'بادبادک', category: 'general', clues: ['با یک نخ بلند در آسمان می‌رقصد', 'اسباب‌بازی کاغذی که عاشق نسیم است'] },
  { word: 'کلید', category: 'general', clues: ['بدون آن در خانه باز نمی‌شود', 'دندانه‌های فلزی کوچک دارد'] },
  { word: 'شمع', category: 'general', clues: ['با هر دقیقه روشن ماندن کوتاه‌تر می‌شود', 'روی کیک تولد فوتش می‌کنند'] },
  { word: 'پرستو', category: 'general', clues: ['پرنده مهاجری که خبر آمدن بهار را می‌آورد', 'دم دوشاخه دارد و زیر سقف لانه می‌سازد'] },
  { word: 'آتشفشان', category: 'general', clues: ['کوهی که وقتی عصبانی شود گدازه بیرون می‌ریزد', 'از دهانه‌اش دود و آتش می‌آید'] },
  { word: 'صندوقچه', category: 'general', clues: ['جعبه قدیمی و چوبی که گنج یا یادگاری تویش می‌گذارند', 'مادربزرگ‌ها قفل کوچکی رویش می‌زدند'] },
  { word: 'پاییز', category: 'general', clues: ['فصل برگ‌های نارنجی و خش‌خش زیر پا', 'شروع مدرسه و خنک شدن هوا'] },
  { word: 'صدف', category: 'general', clues: ['خانه آهکی کوچکی که کنار ساحل پیدا می‌شود', 'گاهی مروارید درونش پنهان است'] },
  { word: 'قایق', category: 'general', clues: ['وسیله نقلیه‌ای که چرخ ندارد و پارو می‌خواهد', 'روی دریاچه آرام شناور است'] },
  { word: 'کوهستان', category: 'general', clues: ['سرزمین قله‌های بلند و هوای خنک', 'جایی که کوهنوردها کوله‌پشتی می‌بندند'] },
  { word: 'ستاره', category: 'general', clues: ['نقطه چشمک‌زن در آسمان شب', 'در کویر هزاران تایش را یکجا می‌بینی'] },
  { word: 'کبوتر', category: 'general', clues: ['پرنده صلح که قدیم‌ها نامه می‌برد', 'در میدان‌های شهر دانه می‌چیند'] },
  { word: 'تاریکی', category: 'general', clues: ['وقتی برق برود همه‌جا را پر می‌کند', 'نقطه مقابل روشنایی'] },
  { word: 'مداد', category: 'general', clues: ['نوک سیاهش با تراش تیز می‌شود', 'نوشته‌اش را می‌توانی پاک کنی'] },
  { word: 'بالن', category: 'general', clues: ['با هوای گرم در آسمان کاپادوکیه بالا می‌رود', 'سبد دارد و بی‌صدا پرواز می‌کند'] },
  { word: 'درخت', category: 'general', clues: ['ریشه در خاک و سایه روی سر رهگذرها', 'هر سال حلقه‌ای به تنه‌اش اضافه می‌شود'] },
  { word: 'پلنگ', category: 'general', clues: ['گربه‌سان تیزرو با خال‌های سیاه', 'در کوه‌های ایران زندگی می‌کند'] },
  { word: 'قطار', category: 'general', clues: ['فقط روی دو خط آهنی موازی می‌دود', 'واگن‌های زیادی را پشت سر هم می‌کشد'] },
  { word: 'مسافر', category: 'general', clues: ['چمدان به دست در فرودگاه یا ایستگاه', 'کسی که از شهری به شهر دیگر می‌رود'] },

  // Cinema & Art
  { word: 'سینما', category: 'cinema', clues: ['سالن تاریک با پرده بزرگ و بوی پاپ‌کورن', 'جایی که فیلم‌ها را دسته‌جمعی می‌بینند'] },
  { word: 'پیانو', category: 'cinema', clues: ['ساز بزرگی با کلاویه‌های سفید و سیاه', 'شوپن و بتهوون برایش قطعات مشهور نوشته‌اند'] },
  { word: 'تئاتر', category: 'cinema', clues: ['بازیگری زنده روی صحنه بدون کات و تدوین', 'در پایانش تماشاگران ایستاده دست می‌زنند'] },
  { word: 'ویولن', category: 'cinema', clues: ['ساز زهی که زیر چانه قرار می‌گیرد و آرشه دارد', 'صدای احساسی و لطیفی در ارکستر دارد'] },
  { word: 'کارگردان', category: 'cinema', clues: ['کسی که پشت دوربین می‌گوید حرکت و کات', 'رهبر اصلی ساخت یک فیلم'] },
  { word: 'نقاشی', category: 'cinema', clues: ['هنر رنگ و قلم‌مو روی بوم', 'مونالیزا مشهورترین نمونه آن است'] },
  { word: 'مجسمه', category: 'cinema', clues: ['تندیس سه‌بعدی از سنگ یا برنز', 'در میدان‌ها و موزه‌ها بی‌حرکت ایستاده'] },
  { word: 'سناریو', category: 'cinema', clues: ['متن کامل دیالوگ‌ها و صحنه‌های یک فیلم', 'قبل از فیلم‌برداری نوشته می‌شود'] },
  { word: 'آهنگساز', category: 'cinema', clues: ['کسی که ملودی و نت‌های موسیقی را خلق می‌کند', 'مغز متفکر پشت موسیقی متن فیلم'] },
  { word: 'گیتار', category: 'cinema', clues: ['ساز شش‌سیمی محبوب کنار آتش و دورهمی', 'هم آکوستیک دارد هم الکتریک'] },
  { word: 'سنتور', category: 'cinema', clues: ['ساز ایرانی ذوزنقه‌ای که با دو مضراب چوبی نواخته می‌شود', 'صدای زنگ‌دار و سنتی دارد'] },
  { word: 'عکاسی', category: 'cinema', clues: ['ثبت یک لحظه برای همیشه با لنز و شاتر', 'بازی با نور و کادربندی'] },
  { word: 'شاعر', category: 'cinema', clues: ['کسی که احساسات را با قافیه و وزن می‌نویسد', 'حافظ و سهراب از مشهورترین‌هایش هستند'] },
  { word: 'سمفونی', category: 'cinema', clues: ['قطعه باشکوه و طولانی برای ارکستر بزرگ', 'نهمینِ بتهوونش از همه معروف‌تر است'] },
  { word: 'پرده', category: 'cinema', clues: ['در سینما تصویر رویش می‌افتد و در تئاتر کنار می‌رود', 'جلو پنجره هم آویزان است'] },
  { word: 'بوم', category: 'cinema', clues: ['پارچه کشیده‌شده روی قاب چوبی برای رنگ روغن', 'زمینه سفید کار نقاش'] },
  { word: 'تار', category: 'cinema', clues: ['ساز سنتی ایرانی با کاسه دوقلو و مضراب', 'یکی از اصلی‌ترین سازهای ردیف ایرانی'] },
  { word: 'اپرا', category: 'cinema', clues: ['نمایشی که تمام دیالوگ‌هایش با آواز کلاسیک خوانده می‌شود', 'در سالن‌های باشکوه ایتالیا مشهور است'] },

  // Geography
  { word: 'شیراز', category: 'geography', clues: ['شهر بهارنارنج، حافظیه و تخت جمشید', 'به مهمان‌نوازی و باغ ارم معروف است'] },
  { word: 'اصفهان', category: 'geography', clues: ['نصف جهان با سی‌وسه‌پل و میدان نقش جهان', 'گز و میناکاری سوغاتش است'] },
  { word: 'تهران', category: 'geography', clues: ['پایتخت شلوغ زیر سایه کوه توچال', 'برج میلاد و آزادی نمادهایش هستند'] },
  { word: 'گیلان', category: 'geography', clues: ['استان سرسبز باران‌های مداوم و شالیزارهای برنج', 'رشت و ماسوله در آن قرار دارند'] },
  { word: 'کیش', category: 'geography', clues: ['جزیره مرجانی جنوبی با کشتی یونانی', 'مقصد محبوب سفرهای ساحلی در خلیج فارس'] },
  { word: 'دماوند', category: 'geography', clues: ['بلندترین قله ایران با کلاه برفی همیشگی', 'تصویرش پشت اسکناس و در افسانه‌هاست'] },
  { word: 'کارون', category: 'geography', clues: ['پرآب‌ترین رودخانه ایران در خوزستان', 'از وسط اهواز می‌گذرد'] },
  { word: 'اقیانوس', category: 'geography', clues: ['پهنه آبی عظیم‌تر از هر دریایی', 'آرام و اطلس از بزرگ‌ترین‌هایش هستند'] },
  { word: 'کویر', category: 'geography', clues: ['سرزمین رمل‌های طلایی و آسمان پرستاره شب', 'مرنجاب و لوت از مشهورترین‌هایش هستند'] },
  { word: 'جزیره', category: 'geography', clues: ['تکه خشکی که از چهار طرف آب دورش را گرفته', 'قشم و هرمز نمونه‌هایش هستند'] },
  { word: 'آبشار', category: 'geography', clues: ['جایی که رودخانه ناگهان از صخره پایین می‌پرد', 'صدای خروشان و خنکی مه در پای آن است'] },
  { word: 'جنگل', category: 'geography', clues: ['انبوه درختان سر به فلک کشیده و کلبه چوبی', 'ریه تنفسی زمین'] },
  { word: 'ونیز', category: 'geography', clues: ['شهر ایتالیایی که به‌جای خیابان، کانال آب دارد', 'با قایق گوندولا در آن می‌گردند'] },
  { word: 'توکیو', category: 'geography', clues: ['پایتخت پرنور ژاپن با قطارهای فوق‌سریع', 'شهر سوشی، انیمه و شکوفه‌های گیلاس'] },
  { word: 'پاریس', category: 'geography', clues: ['شهر نور با برج ایفل و موزه لوور', 'کافه‌های پیاده‌رو و کروسان معروف دارد'] },
  { word: 'زاگرس', category: 'geography', clues: ['رشته‌کوه کشیده‌شده در غرب ایران با جنگل بلوط', 'زیستگاه عشایر و چشمه کوهرنگ'] },
  { word: 'استانبول', category: 'geography', clues: ['شهری که نیمی در آسیا و نیمی در اروپا است', 'تنگه بسفر و ایاصوفیه در آن قرار دارد'] },

  // Food & Cafe
  { word: 'اسپرسو', category: 'food', clues: ['شات کوچک و غلیظ قهوه با لایه کرما', 'پایه اصلی لاته و آمریکانو'] },
  { word: 'کاپوچینو', category: 'food', clues: ['نوشیدنی گرم کافه‌ای با فوم شیر غلیظ و پودر کاکائو', 'اسم ایتالیایی دارد و صبح‌ها می‌نوشند'] },
  { word: 'زعفران', category: 'food', clues: ['طلای سرخ ایران که به برنج عطر و رنگ می‌دهد', 'بیشترین تولیدش در خراسان است'] },
  { word: 'پسته', category: 'food', clues: ['مغز سبز و خندانِ آجیل شب عید', 'رفسنجان به آن معروف است'] },
  { word: 'بستنی', category: 'food', clues: ['دسر یخی و شیرینِ روزهای داغ تابستان', 'اگر دیر بخوری آب می‌شود'] },
  { word: 'شکلات', category: 'food', clues: ['شیرینی قهوه‌ای محبوب که از دانه کاکائو می‌آید', 'هم تلخ دارد هم شیری'] },
  { word: 'قرمه‌سبزی', category: 'food', clues: ['سلطان خورش‌های ایرانی با لوبیا و لیموعمانی', 'عطر سبزی سرخ‌شده‌اش همه خانه را می‌گیرد'] },
  { word: 'فسنجان', category: 'food', clues: ['خورش مجلسی با گردو و رب انار', 'هم ملس درست می‌کنند هم ترش'] },
  { word: 'دارچین', category: 'food', clues: ['ادویه خوش‌عطر چوبی روی شله‌زرد و چای', 'پودر قهوه‌ای با طبع گرم'] },
  { word: 'باقلوا', category: 'food', clues: ['شیرینی لایه‌لایه شهددار با پسته و بادام', 'قزوین و یزد و استانبول به آن مشهورند'] },
  { word: 'لیموناد', category: 'food', clues: ['نوشیدنی خنک، ترش و شیرین با نعناع و یخ', 'زردرنگ و عالی برای تابستان'] },
  { word: 'تیرامیسو', category: 'food', clues: ['دسر ایتالیایی با طعم قهوه و پنیر ماسکارپونه', 'معنی اسمش یعنی مرا بالا بکش'] },
  { word: 'کروسان', category: 'food', clues: ['نان هلالی و لایه‌لایه فرانسوی کنار قهوه صبحانه', 'پوسته‌اش ترد و کره‌ای است'] },
  { word: 'چای', category: 'food', clues: ['نوشیدنی همیشگی ایرانی‌ها در استکان کمرباریک', 'با نبات یا قند می‌چسبد'] },
  { word: 'انار', category: 'food', clues: ['میوه یاقوتی شب یلدا با صدها دانه قرمز', 'پوستش سفت و داخلش پر از دانه آبدار است'] },
  { word: 'کباب', category: 'food', clues: ['غذای سیخی روی ذغال با گوجه کبابی و سماق', 'بویش در بازار سنتی آدم را گرسنه می‌کند'] },
  { word: 'گردو', category: 'food', clues: ['مغز خوراکی که شکلش شبیه مغز انسان است', 'در صبحانه کنار پنیر می‌خورند'] },

  // Science & Tech
  { word: 'کهکشان', category: 'science', clues: ['مجموعه میلیاردها ستاره مثل راه شیری', 'جزیره‌ای عظیم در فضا'] },
  { word: 'تلسکوپ', category: 'science', clues: ['دوربین غول‌پیکر برای دیدن سیاره‌ها و ماه', 'جیمز وب و هابل معروف‌ترین‌هایش هستند'] },
  { word: 'الگوریتم', category: 'science', clues: ['دستورالعمل گام‌به‌گام برای حل مسئله در برنامه‌نویسی', 'اسمش از دانشمند ایرانی خوارزمی می‌آید'] },
  { word: 'ماهواره', category: 'science', clues: ['دستگاهی که در مدار زمین می‌چرخد و سیگنال می‌فرستد', 'برای GPS و هواشناسی حیاتی است'] },
  { word: 'الکتریسیته', category: 'science', clues: ['نیرویی که لامپ‌ها و گوشی‌ها را زنده نگه می‌دارد', 'رعدوبرق نمونه طبیعی آن است'] },
  { word: 'آهنربا', category: 'science', clues: ['فلزات را بی‌آنکه لمس کند به سمت خود می‌کشد', 'دو قطب شمال و جنوب دارد'] },
  { word: 'ربات', category: 'science', clues: ['ماشین هوشمندی که کارهای انسان را خودکار انجام می‌دهد', 'هم در کارخانه هست هم در فیلم‌های علمی‌تخیلی'] },
  { word: 'میکروسکوپ', category: 'science', clues: ['ابزار آزمایشگاهی برای دیدن سلول‌ها و دنیای ریز', 'چیزی که چشم عادی نمی‌بیند را بزرگ می‌کند'] },
  { word: 'جاذبه', category: 'science', clues: ['نیرویی که سیب نیوتن را پایین انداخت', 'بدون آن همه روی هوا شناور می‌شدیم'] },
  { word: 'لیزر', category: 'science', clues: ['پرتو نور باریک، متمرکز و بسیار دقیق', 'در پزشکی و برش صنعتی کاربرد دارد'] },
  { word: 'سیاه‌چاله', category: 'science', clues: ['جرم فضایی که حتی نور هم از دستش فرار نمی‌کند', 'مرموزترین پدیده کیهان'] },
  { word: 'اکسیژن', category: 'science', clues: ['گازی که هر ثانیه برای زنده ماندن نفس می‌کشیم', 'درخت‌ها آن را تولید می‌کنند'] },
  { word: 'کامپیوتر', category: 'science', clues: ['مغز الکترونیکی روی میز با نمایشگر و صفحه‌کلید', 'بدونش دنیای دیجیتال امروز وجود نداشت'] },
  { word: 'موشک', category: 'science', clues: ['وسیله پرقدرتی که فضانوردها را به مدار می‌برد', 'هنگام پرتاب ستون بزرگی از آتش می‌سازد'] },
  { word: 'سیاره', category: 'science', clues: ['جرم کروی بزرگی که به دور خورشید می‌چرخد', 'مریخ و زحل از معروف‌ترین‌هایش هستند'] },
  { word: 'مولکول', category: 'science', clues: ['اتم‌هایی که به هم پیوند خورده‌اند مثل آب', 'واحد سازنده مواد شیمیایی'] },

  // Sports
  { word: 'شطرنج', category: 'sports', clues: ['جنگ فکری ۶۴ خانه با شاه و وزیر', 'در پایانش می‌گویند کیش و مات'] },
  { word: 'فوتبال', category: 'sports', clues: ['محبوب‌ترین ورزش جهان با ۱۱ بازیکن و یک توپ', 'وقتی توپ وارد دروازه شود ورزشگاه منفجر می‌شود'] },
  { word: 'والیبال', category: 'sports', clues: ['ورزش تیمی با تور وسط که توپ نباید به زمین بخورد', 'اسپک و دفاع روی تور از حرکاتش است'] },
  { word: 'بسکتبال', category: 'sports', clues: ['توپ نارنجی را باید داخل حلقه بلند بیندازند', 'ورزش قدبلندها و دانک زدن'] },
  { word: 'شنا', category: 'sports', clues: ['مسابقه سرعت داخل آب استخر', 'کرال و پروانه از سبک‌هایش است'] },
  { word: 'تنیس', category: 'sports', clues: ['ورزش راکت و توپ زرد روی زمین خاکی یا چمن', 'ویمبلدون مشهورترین تورنمنتش است'] },
  { word: 'المپیک', category: 'sports', clues: ['بزرگ‌ترین رویداد ورزشی جهان هر چهار سال یک‌بار', 'نمادش پنج حلقه رنگی درهم‌تنیده است'] },
  { word: 'دوچرخه', category: 'sports', clues: ['وسیله دوچرخ که با رکاب زدن حرکت می‌کند', 'در مسابقات تور دو فرانس می‌تازد'] },
  { word: 'اسکی', category: 'sports', clues: ['سر خوردن سریع روی پیست برفی کوهستان', 'چوب‌دستی و عینک مخصوص می‌خواهد'] },
  { word: 'کشتی', category: 'sports', clues: ['ورزش اول و پهلوانی ایران روی تشک', 'تختی اسطوره فراموش‌نشدنی آن است'] },
  { word: 'مدال', category: 'sports', clues: ['نشان طلا، نقره یا برنزی که روی سکو به گردن می‌اندازند', 'رویای هر قهرمان ورزشی'] },
  { word: 'داور', category: 'sports', clues: ['کسی که سوت می‌زند و کارت زرد و قرمز می‌دهد', 'قاضی داخل زمین مسابقه'] },
  { word: 'پینگ‌پنگ', category: 'sports', clues: ['تنیس مینیاتوری و فوق‌سریع روی میز آبی یا سبز', 'توپش خیلی سبک است'] },
  { word: 'ورزشگاه', category: 'sports', clues: ['بنای بزرگ پر از سکو برای ده‌ها هزار تماشاگر', 'آزادی و نیوکمپ نمونه‌هایش هستند'] },
];

export const PERSIAN_WORD_BANK: Record<WordCategoryId, string[]> = {
  general: WORD_CLUE_ENTRIES.filter((e) => e.category === 'general').map((e) => e.word),
  cinema: WORD_CLUE_ENTRIES.filter((e) => e.category === 'cinema').map((e) => e.word),
  geography: WORD_CLUE_ENTRIES.filter((e) => e.category === 'geography').map((e) => e.word),
  food: WORD_CLUE_ENTRIES.filter((e) => e.category === 'food').map((e) => e.word),
  science: WORD_CLUE_ENTRIES.filter((e) => e.category === 'science').map((e) => e.word),
  sports: WORD_CLUE_ENTRIES.filter((e) => e.category === 'sports').map((e) => e.word),
};

export function normalizePersian(text: string): string {
  if (!text) return '';
  return String(text)
    .trim()
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/\u200C/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/\s+/g, '')
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u0640/g, '')
    .toLowerCase()
    .trim();
}

export function sanitizeSecretWord(text: string): string {
  if (!text) return '';
  return String(text)
    .replace(/[\u200B\u200D-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isInvisibleRevealChar(ch: string): boolean {
  return !ch || ch === ' ' || ch === '\u200C' || ch === '\u0640' || /[\u064B-\u065F\u0670]/.test(ch);
}

export function countVisibleLetters(word: string): number {
  let count = 0;
  for (const ch of word) {
    if (!isInvisibleRevealChar(ch)) count += 1;
  }
  return count;
}

/**
 * Advances `revealedLength` by one visible letter and automatically includes any
 * trailing ZWNJ/space/diacritic characters so a successful contact never wastes
 * a turn revealing an invisible half-space.
 */
export function advanceRevealedLength(word: string, currentLen: number): number {
  if (!word) return 0;
  let idx = Math.max(0, Math.min(word.length, currentLen));
  if (idx >= word.length) return word.length;

  // Skip any leading invisible chars before the next visible letter
  while (idx < word.length && isInvisibleRevealChar(word[idx])) {
    idx += 1;
  }
  // Reveal one visible letter
  if (idx < word.length) {
    idx += 1;
  }
  // Consume any trailing ZWNJ / spaces / diacritics right after it
  while (idx < word.length && isInvisibleRevealChar(word[idx])) {
    idx += 1;
  }
  return idx;
}

export function pickRandomWord(
  category: WordCategoryId,
  excludeNormalized?: Set<string>,
  customWords?: string[]
): string {
  const pool =
    customWords && customWords.length > 0
      ? customWords
      : PERSIAN_WORD_BANK[category] || PERSIAN_WORD_BANK.general;

  if (excludeNormalized && excludeNormalized.size > 0) {
    const fresh = pool.filter((w) => !excludeNormalized.has(normalizePersian(w)));
    if (fresh.length > 0) {
      return fresh[Math.floor(Math.random() * fresh.length)];
    }
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

export function findBotClueByPrefix(
  category: WordCategoryId,
  prefix: string,
  excludeNormalized: Set<string>
): { word: string; clue: string } | null {
  const normPrefix = normalizePersian(prefix);
  if (!normPrefix) return null;

  const isEligible = (entry: WordClueEntry) => {
    const normWord = normalizePersian(entry.word);
    return (
      normWord.startsWith(normPrefix) &&
      normWord.length > normPrefix.length &&
      !excludeNormalized.has(normWord)
    );
  };

  // Prefer matching category first, then fall back to all categories so bots never get stuck
  const preferred = WORD_CLUE_ENTRIES.filter((entry) => entry.category === category && isEligible(entry));
  const allMatches = preferred.length > 0 ? preferred : WORD_CLUE_ENTRIES.filter(isEligible);

  if (allMatches.length === 0) return null;
  const chosen = allMatches[Math.floor(Math.random() * allMatches.length)];
  const clue = chosen.clues[Math.floor(Math.random() * chosen.clues.length)];
  return { word: chosen.word, clue };
}

export function findCandidateWordsByPrefix(prefix: string): string[] {
  const normPrefix = normalizePersian(prefix);
  if (!normPrefix) return [];
  return WORD_CLUE_ENTRIES.filter((entry) => {
    const normWord = normalizePersian(entry.word);
    return normWord.startsWith(normPrefix) && normWord.length > normPrefix.length;
  }).map((e) => e.word);
}
