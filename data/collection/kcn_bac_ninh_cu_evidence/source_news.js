var MAIN_TEMPLATE_FILE = getContextPath() + "/news_page_template/template.html";
var TEMPLATES_FILE = {
	paging : {
		location : MAIN_TEMPLATE_FILE,
		id : "paging"
	},
	news_display_type_title_only : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_title_only"
	},
	news_display_type_summary : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_summary"
	}
	,
	news_display_type_table : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_table"
	}
	,
	news_display_type_visitor : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_visitor"
	},
	news_display_type_combined : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_combined"
	},
	news_display_type_title_only_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_title_only_notime"
	},
	news_display_type_summary_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_summary_notime"
	},
	news_display_type_visitor_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_visitor_notime"
	},
	news_display_type_combined_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_combined_notime"
	},
	news_display_type_combined_small_image : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_combined_small_image"
	},
	news_display_type_combined_small_image_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_combined_small_image_notime"
	},
	news_display_type_3_combined : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_3_combined"
	},
	news_display_type_3_combined_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_3_combined_notime"
	},
	news_display_type_title_image : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_title_image"
	},
	news_display_type_title_image_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_title_image_notime"
	},
	news_display_type_longform : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_longform"
	},
	news_display_type_longform_notime : {
		location : MAIN_TEMPLATE_FILE,
		id : "news_display_type_longform_notime"
	}
};

var DISPLAY_TYPE_TEMPLATE_NAME = {
	"portlet.news.config.display-type.title-only" : "news_display_type_title_only",
	"portlet.news.config.display-type.title-only-notime" : "news_display_type_title_only_notime",
	"portlet.news.config.display-type.summary" : "news_display_type_summary",
	"portlet.news.config.display-type.summary-notime" : "news_display_type_summary_notime",
	"portlet.news.config.display-type.visitor" : "news_display_type_visitor",
	"portlet.news.config.display-type.visitor-notime" : "news_display_type_visitor_notime",
	"portlet.news.config.display-type.combined" : "news_display_type_combined",
	"portlet.news.config.display-type.combined-notime" : "news_display_type_combined_notime",
	"portlet.news.config.display-type.combined.small.image" : "news_display_type_combined_small_image",
	"portlet.news.config.display-type.combined.small.image-notime" : "news_display_type_combined_small_image_notime",
	"portlet.news.config.display-type.3.combined" : "news_display_type_3_combined",
	"portlet.news.config.display-type.3.combined-notime" : "news_display_type_3_combined_notime",
	"portlet.news.config.display-type.title-image" : "news_display_type_title_image",
	"portlet.news.config.display-type.title-image-notime" : "news_display_type_title_image_notime",
	"portlet.news.config.display-type.longform" : "news_display_type_longform",
	"portlet.news.config.display-type.longform-notime" : "news_display_type_longform_notime"
};

function randonLetterString(length) {
	return randomString(length,
			"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz");
}

/**
 * @author ThangBN1
 */
function randomAlphabetString(length) {
	return randomString(length,
			"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
}

/**
 * @author ThangBN1
 */
function randomString(length, possible) {
	if (length === undefined) {
		length = 5;
	}
	var text = "";

	for (var i = 0; i < length; i++)
		text += possible.charAt(Math.floor(Math.random() * possible.length));

	return text;
}


/* render paging */
function renderPageAndPaginator_new(data, divId) {	
	/*if not contain data , load first page*/
	/*console.log("data.items:", data.items);*/
	if (data.items == undefined) {
		getPage_new(data, 1);
		return;
	}
	renderPaginator_new(data, divId);
	waitUntilAvailable(data.renderPageJsFunction, function() {
		$(data.pageWrapperCSSSelector).empty();
		window[data.renderPageJsFunction](data, data.pageWrapperCSSSelector);
	});
}

function waitUntilAvailable(functionName, callback) {
	var retryTime = 0;
	var intervalLoadPage = setInterval(function() {
		if (retryTime == 10) {
			clearInterval(intervalLoadPage);
		}
		if (window[functionName] !== undefined) {
			clearInterval(intervalLoadPage);
			callback();
		}
	}, 500);
}

function getPage_new(oldData, pageNum) {

	if (pageNum == oldData.currentPageNum && oldData.searchKey == undefined) {
		return;
	}

	var loadPageURL = oldData.loadPageURL;
	var keyword = '';
	if (oldData.searchKey != undefined) {
		keyword = $(oldData.searchKey).val();
	}
	if (oldData.searchButton != undefined) {
		$(oldData.searchButton).attr('onclick','getPage_new('+oldData.id+', 1)');
	}
	
	$.ajax({
		sync : false,
		url : loadPageURL,
		data : {
			'pageNum' : pageNum,
			'recordPerPage' : oldData.recordPerPage,
			'keyword' : keyword
		},
		dataType : 'json',
		success : function(newPageData) {
			if (loadPageURL == null && newPageData.loadPageURL == null) {
				console
						.log("can not find load page URL in the response and old data object");
				return;
			}
			_.extend(oldData, newPageData);
			if (newPageData.loadPageURL == undefined
					|| newPageData.loadPageURL == null) {
				oldData.loadPageURL = loadPageURL;
			}
			renderPageAndPaginator_new(oldData);
		},
		error : function(response) {
			console.log("error: ", response);
		}
	});
}

/**
 * render paginator markup
 * 
 * @author ThangBN1
 */
function renderPaginator_new(data, divId) {

	if (divId === undefined) {
		divId = data.id;
	} else {
		data.id = divId;
	}
	
	window[data.id] = data;

	if (data.items.length > 0) {
		
		var startPage = data.currentPageNum - 1;

		var endPage = (startPage + data.pageRange);
		if (endPage > data.totalPageNum) {
			endPage = data.totalPageNum;
			startPage = endPage - data.pageRange + 1;
			if (startPage < 1) {
				startPage = 1;
			}
		}
		
		data.pages = [];
		for (var i = startPage; i < endPage; i++) {
			if ((i + 1) == data.currentPageNum) {
				data.pages.push({
					index : i + 1,
					active : true
				});
			} else {
				data.pages.push({
					index : i + 1
				});
			}
		}

		loadTemplate("paging", function(template) {
			var newPageHTML = Mustache.render(template, data);
			$('#' + divId).html(newPageHTML);
		});
	}
}

/**
 * Load template from name config in TEMPLATES_FILE
 * 
 * @author ThangBN1
 * @param templateName
 * @param callback :
 *            callback function to handle received template
 */
function loadTemplate(templateName, callback) {
	var currentTemplate = TEMPLATES_FILE[templateName];
	if (currentTemplate.HTMLcontent == undefined) {
		$.get(currentTemplate.location, function(content) {
			if (currentTemplate.id != undefined) {
				var find = $(content).filter("#" + currentTemplate.id);
				content = find.html();
			}
			currentTemplate.HTMLcontent = content;
			callback(content);
		});
	} else {
		callback(currentTemplate.HTMLcontent);
	}
}

/* render by category */

function renderListByCategoryPage(data, cssSelector) {
	if (typeof data.displayType == 'undefined' || data.displayType == "") {
		return;
	}
	const regex = "<[^>]*>";
	if (data.displayType.includes('portlet.news.config.display-type.3.combined')) {
		data.first = data.items[0];
		data.second = data.items[1];
		data.third = data.items.slice(2);
	}else{
		data.first = data.items[0];
		data.second = data.items.slice(1);
	}

	var typeDisplay = data.displayType;
	
	if(data.showDateTime == false) {
		typeDisplay+="-notime";
	}
	loadTemplate(DISPLAY_TYPE_TEMPLATE_NAME[typeDisplay], function(htmlTemplate) {
		$(cssSelector).html(Mustache.render(htmlTemplate, data));
	});
}

function isHTML(str) {
	var regex = "<[^>]*>";
	if (str != "" && str.match(regex)) {
		return true;
	}
	return false;
}


/* render by category table */
function renderListByCategoryPageTable(data, cssSelector) {
	//console.log("data: ", data);
	/*transform data to display in table*/ 
	var fields = data.detailTableFields;
	var portalURL = data.portalURL;
	_.each(data.items, function(item, i, list) {
		item.ordinal = i + 1;
		var otherProps = item.otherProps;
		var newOtherProps = [];
		var attachFiles = [];
		var links = [];
		/*if prop count equal to detail table rows field, simply loop and push*/ 
		/* to the array*/
		if (_.keys(otherProps).length == fields.length) {
			for (prop in otherProps) {
				if ($.trim(prop) == "VÄn báº£n ÄÃ­nh kÃ¨m" && otherProps[prop] != "") {
					var urls = otherProps[prop].split(',');
					var i = urls.length;
					var urlsSplit = urls[0].split('/');
					var attackFileName = urlsSplit[urlsSplit.length -2];
					for(var j=0; j<i; j++){
						links.push({link : portalURL +urls[j]});
					}
					attachFiles.push({
						key : prop,
						value : links,
						name: attackFileName
					});
					continue;
				} 
				if($.trim(prop) != 'Ná»i dung'){
					newOtherProps.push({
						key : prop,
						value : otherProps[prop]
					});
				}
			}
		} else {
			/* if not, loop and check push to the array*/
			_.each(fields, function(field, index, list1) {
				if (otherProps[field] != undefined) {
					newOtherProps.push({
						key : field,
						value : otherProps[field]
					});
				} else {
					newOtherProps.push({
						key : field,
						value : ""
					});
				}
			});
		}
		item.newOtherProps = newOtherProps;
		item.attachFiles = attachFiles;
	});

	loadTemplate("news_display_type_table", function(htmlTemplate) {
		$(cssSelector).html(Mustache.render(htmlTemplate, data));
	});
}


function loadCategoryPageTab(categoryId, tabContentId, URL, includePaging) {
	$.ajax({
		async: true,
		url : URL,
		data : {
			categoryId : categoryId
		},
		dataType : 'json',
		type: 'GET',
		success : function(data) {
			var string = "#" + tabContentId + " .list_new";
			if (includePaging == true) {
				data.renderPageJsFunction = "renderListByCategoryPage";
				data.pageWrapperCSSSelector = string;
				var pagingWrpDiv = $('#' + tabContentId + ' div.paging');
				pagingWrpDiv.attr('id', randonLetterString(10));
				renderPageAndPaginator_new(data, pagingWrpDiv.attr('id'));
			} else {
				renderListByCategoryPage(data, string);
			}
			$('#' + tabContentId + ' .link_more').attr('href',data.viewAllURL);
		},
		error : function(e) {
			console.log(e);
		}
	});
}