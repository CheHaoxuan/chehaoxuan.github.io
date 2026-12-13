const app = Vue.createApp({
    mixins: Object.values(mixins),
    data() {
        return {
            loading: false,
            hiddenMenu: false,
            showMenuItems: false,
            menuColor: false,
            scrollTop: 0,
            renderers: [],
        };
    },
    mounted() {
        window.addEventListener("scroll", this.handleScroll, { passive: true });
        this.render();
    },
    methods: {
        render() {
            for (let i of this.renderers) i();
        },
        handleScroll() {
            let wrap = this.$refs.homePostsWrap;
            let newScrollTop = document.documentElement.scrollTop;
            this.hiddenMenu = (newScrollTop > 80 && this.scrollTop < newScrollTop);
            if (this.hiddenMenu) this.showMenuItems = false;
            if (wrap) this.menuColor = (newScrollTop <= window.innerHeight - 100);
            this.scrollTop = newScrollTop;
        },
    },
});
app.mount("#layout");
