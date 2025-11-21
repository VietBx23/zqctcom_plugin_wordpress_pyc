const express = require("express");
const axios = require("axios");
const cheerio = require("cheerio");
const pLimit = require("p-limit");

const app = express();

// --- Song song ---
const concurrencyBooks = 20;    // số truyện crawl đồng thời
const concurrencyChapters = 40; // số chương crawl đồng thời

const limitBooks = pLimit(concurrencyBooks);
const limitChapters = pLimit(concurrencyChapters);

// Lấy danh sách truyện từ page
async function getBookList(page) {
    const URL = `https://www.zq-ct.com/book/dushi/p_${page}/`;

    try {
        const { data } = await axios.get(URL, {
            headers: { "User-Agent": "Mozilla/5.0" },
        });

        const $ = cheerio.load(data);
        const books = [];

        $(".lis_item").each((_, el) => {
            const titleEl = $(el).find("a.nm");
            const title = titleEl.attr("title")?.trim() || "";
            const link = titleEl.attr("href")?.trim() || "";

            let img = $(el).find(".ps img").attr("src") || "";
            if (!img.startsWith("http")) img = "https://www.zq-ct.com" + img;

            const tags = $(el).find(".tags").text().trim();
            const author = tags.match(/作者:([^　]+)/)?.[1]?.trim() || "";
            const category = tags.match(/分类:([^　]+)/)?.[1]?.trim() || "";

            books.push({
                title,
                bookUrl: link,
                cover_image: img,
                author,
                genres: [category],
            });
        });

        console.log(`📚 Tìm thấy ${books.length} truyện trong page ${page}`);
        return books;
    } catch (err) {
        console.log("❌ Lỗi getBookList:", err.message);
        return [];
    }
}

// Lấy description trong truyện
async function getDescription(bookUrl) {
    try {
        const { data } = await axios.get(bookUrl, {
            headers: { "User-Agent": "Mozilla/5.0" },
        });
        const $ = cheerio.load(data);

        return $(".det_con.show").text().trim() || "";
    } catch {
        return "";
    }
}

// Lấy nội dung chapter
async function getChapter(chapterUrl) {
    try {
        const { data } = await axios.get(chapterUrl, {
            headers: { "User-Agent": "Mozilla/5.0" },
        });

        const $ = cheerio.load(data);
        return $(".art_cnt").text().trim();
    } catch {
        return "";
    }
}

// Lấy danh sách chapter (crawl đến khi hết hoặc đến giới hạn)
async function getChapters(bookUrl, numChapters) {
    const chapters = [];

    for (let i = 0; i < numChapters; i++) {
        const url = `${bookUrl}${bookUrl.endsWith("/") ? "" : "/"}${i}/`;

        const content = await limitChapters(() => getChapter(url));

        if (!content) break;

        chapters.push({
            title: `第${i + 1}章`,
            content,
        });
    }

    return chapters;
}

// --- API ---
app.get("/crawl", async (req, res) => {
    const page = Number(req.query.page) || 1;
    const numChapters = Number(req.query.num_chapters) || 20;

    console.log(`\n🔥 Bắt đầu crawl page ${page}, tối đa ${numChapters} chương mỗi truyện...\n`);

    const books = await getBookList(page);

    // ⭐ Crawl song song 10 truyện 1 lúc
    const results = await Promise.all(
        books.map((book, index) =>
            limitBooks(async () => {
                console.log(`➡ Crawl truyện ${index + 1}/${books.length}: ${book.title}`);

                book.description = await getDescription(book.bookUrl);
                book.chapters = await getChapters(book.bookUrl, numChapters);

                console.log(`   ✔ Hoàn tất: ${book.chapters.length} chương`);
                return book;
            })
        )
    );

    console.log(`\n🎉 Hoàn tất! Crawl được ${results.length} truyện.`);

    res.json({
        page,
        total_books: results.length,
        results,
    });
});

// Start server
app.listen(3000, () => console.log("Server chạy tại http://localhost:3000"));
